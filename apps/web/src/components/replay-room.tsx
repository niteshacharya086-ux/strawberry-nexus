import { useEffect, useRef, useState } from 'react'
import { Clapperboard } from 'lucide-react'
import { AsyncForm, Button, EmptyState, Field, Modal, PageHeading, Panel } from './ui'
import { useWorkspace } from '../lib/workspace'
import { newId } from '../lib/projects'
import { clampTime, formatTime, parseTime } from '../lib/replay-time'
import type { Annotation, ExternalVideo, Project, Replay } from '../lib/models'

function VideoForm({ video, close, saved }: { video?: ExternalVideo; close: () => void; saved: (id: string, file?: File) => void }) {
  const { execute } = useWorkspace()
  const [file, setFile] = useState<File>()
  const [location, setLocation] = useState(video?.location ?? '')
  return <Modal title={video ? 'Edit video reference' : 'Add video reference'} description="Files stay on your device. Choose a file for this session or enter a location." onClose={close}>
    <AsyncForm submitLabel="Save reference" onClose={close} onSubmit={async data => {
      const id = video?.id ?? newId()
      await execute({ type: 'put_external_video', video: { id, name: String(data.get('name')).trim(), location: location.trim() } })
      saved(id, file)
    }}>
      <Field label="Video name"><input name="name" required maxLength={256} defaultValue={video?.name} /></Field>
      <Field label="Local video file (optional)"><input type="file" accept="video/*" onChange={e => {
        const f = e.target.files?.[0]; setFile(f); if (f) setLocation(f.name)
      }} /></Field>
      <Field label="External location"><input required maxLength={2048} value={location} onChange={e => setLocation(e.target.value)} placeholder="File name, path or video URL" /></Field>
    </AsyncForm>
  </Modal>
}
function ReplayForm({ project, replay, close, saved }: { project: Project; replay?: Replay; close: () => void; saved: (id: string) => void }) {
  const { execute } = useWorkspace()
  return <Modal title={replay ? 'Edit replay' : 'Create replay'} onClose={close}>
    <AsyncForm submitLabel="Save replay" onClose={close} onSubmit={async data => {
      const id = replay?.id ?? newId()
      await execute({ type: 'put_replay', replay: { id, name: String(data.get('name')).trim(),
        assetId: String(data.get('asset')), durationSeconds: Number(data.get('duration')), annotations: replay?.annotations ?? [] } })
      saved(id)
    }}>
      <Field label="Replay name"><input name="name" required maxLength={256} defaultValue={replay?.name} /></Field>
      <Field label="Video reference"><select name="asset" required defaultValue={replay?.assetId ?? ''}><option value="">Choose video</option>
        {(project.externalVideos ?? []).map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
      <Field label="Duration (seconds)"><input name="duration" type="number" required min=".001" step="any" max="31536000" defaultValue={replay?.durationSeconds} /></Field>
    </AsyncForm>
  </Modal>
}
function AnnotationForm({ project, annotation, time, duration, close, save }: {
  project: Project; annotation?: Annotation; time: number; duration: number; close: () => void; save: (a: Annotation) => Promise<void>
}) {
  const [stamp, setStamp] = useState(annotation ? formatTime(annotation.timeSeconds) : formatTime(time))
  const [kind, setKind] = useState<'note' | 'bookmark'>(annotation?.kind ?? 'note')
  return <Modal title={annotation ? 'Edit timeline entry' : 'Add timeline entry'} onClose={close}>
    <AsyncForm submitLabel="Save entry" onClose={close} onSubmit={async data => {
      const parsed = parseTime(stamp)
      if (parsed === null || parsed > duration) throw new Error('Enter a valid timestamp within the replay duration.')
      await save({ id: annotation?.id ?? newId(), timeSeconds: parsed, text: String(data.get('text')).trim(),
        kind: data.get('kind') as 'note' | 'bookmark', phaseId: String(data.get('phase') ?? '') || null,
        boardId: String(data.get('board') ?? '') || null, screenshotReference: String(data.get('screenshot') ?? '').trim() || null })
    }}>
      <Field label="Timestamp"><input required value={stamp} onChange={e => setStamp(e.target.value)} placeholder="00:30.000" /></Field>
      <Field label="Entry type"><select name="kind" value={kind} onChange={e => setKind(e.target.value as 'note' | 'bookmark')}><option value="note">Note</option><option value="bookmark">Bookmark</option></select></Field>
      <Field label="Entry text"><textarea name="text" required rows={3} maxLength={kind === 'bookmark' ? 256 : 16384} defaultValue={annotation?.text} /></Field>
      <Field label="Battle phase"><select name="phase" defaultValue={annotation?.phaseId ?? ''}><option value="">None</option>
        {project.strategies.flatMap(s => s.phases.map(p => <option key={p.id} value={p.id}>{s.name} · {p.name}</option>))}</select></Field>
      <Field label="Tactical map"><select name="board" defaultValue={annotation?.boardId ?? ''}><option value="">None</option>
        {project.boards.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
      <Field label="Screenshot reference"><input name="screenshot" maxLength={2048} defaultValue={annotation?.screenshotReference ?? ''} placeholder="File path or URL" /></Field>
    </AsyncForm>
  </Modal>
}
export function ReplayRoom() {
  const { active: project, execute, notify } = useWorkspace()
  const [replayId, setReplayId] = useState('')
  const [videoForm, setVideoForm] = useState<ExternalVideo | 'new' | null>(null)
  const [replayForm, setReplayForm] = useState<Replay | 'new' | null>(null)
  const [entry, setEntry] = useState<Annotation | 'new' | null>(null)
  const [sources, setSources] = useState<Record<string, string>>({})
  const urls = useRef(new Map<string, string>())
  const video = useRef<HTMLVideoElement>(null)
  const [source, setSource] = useState('')
  const [time, setTime] = useState(0)
  const [mediaDuration, setMediaDuration] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [mediaError, setMediaError] = useState('')
  useEffect(() => () => { for (const url of urls.current.values()) URL.revokeObjectURL(url); urls.current.clear() }, [])
  const replay = project?.replays.find(r => r.id === replayId) ?? project?.replays[0]
  const asset = project?.externalVideos?.find(v => v.id === replay?.assetId)
  useEffect(() => {
    setSource(replay ? sources[replay.assetId] ?? '' : '')
    setTime(0); setMediaDuration(0); setMediaError('')
  }, [replay?.id, replay?.assetId, sources]) // Reset playback when the selected media changes.
  function attach(id: string, file?: File) {
    if (!file) return
    const old = urls.current.get(id)
    if (old) URL.revokeObjectURL(old)
    const url = URL.createObjectURL(file)
    urls.current.set(id, url); setSources(s => ({ ...s, [id]: url }))
  }
  if (!project) return <><PageHeading title="Replay Room" description="Review local recordings." /><Panel><EmptyState icon={Clapperboard} title="Select a project" description="Open a project in File Manager." /></Panel></>
  function switchReplay(id: string) {
    setReplayId(id); setTime(0); setMediaDuration(0); setMediaError('')
  }
  function seek(t: number) {
    const value = clampTime(t, replay?.durationSeconds ?? 0)
    setTime(value)
    if (video.current && source && video.current.readyState > 0) video.current.currentTime = clampTime(value, mediaDuration || replay?.durationSeconds || 0)
  }
  async function saveEntry(a: Annotation) {
    if (!replay) return
    const annotations = [...replay.annotations.filter(x => x.id !== a.id), a].sort((x, y) => x.timeSeconds - y.timeSeconds)
    await execute({ type: 'put_replay', replay: { ...replay, annotations } })
  }
  function loadUrl() {
    try {
      const url = new URL(asset?.location ?? '')
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Choose a local file for this reference.')
      setSource(url.href); setTime(0); setMediaDuration(0); setMediaError('')
    } catch { setMediaError('This reference is not an HTTP video URL. Attach a local file instead.') }
  }
  return <>
    <PageHeading eyebrow="PLANNING" title="Replay Room" description="Review recordings and organize timestamped observations."
      actions={<><Button onClick={() => setVideoForm('new')}>Add video reference</Button>
        <Button variant="primary" disabled={!(project.externalVideos?.length)} onClick={() => setReplayForm('new')}>Create replay</Button></>} />
    <Panel><div className="panel-heading"><h2>Replay library</h2></div><div className="roster-toolbar">
      <select aria-label="Current replay" value={replay?.id ?? ''} onChange={e => switchReplay(e.target.value)}>
        <option value="" disabled>Select replay</option>{project.replays.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
      {replay && <><Button onClick={() => setReplayForm(replay)}>Edit replay</Button><Button onClick={() => {
        if (window.confirm('Remove this replay and its timeline entries?')) void execute({ type: 'remove_replay', id: replay.id }).then(() => switchReplay('')).catch((e: unknown) => notify(String(e), 'error'))
      }}>Remove replay</Button></>}
    </div>{!replay && <EmptyState icon={Clapperboard} title="No replays yet" description="Add a video reference, then create a replay." />}</Panel>
    {replay && <Panel className="data-section"><div className="panel-heading"><h2>{replay.name}</h2></div>
      <p className="data-caption">{asset?.name ?? 'Unlinked video reference'} · {asset?.location ?? 'Edit the replay to link a video'}</p>
      <div className="roster-toolbar">
        <label className="field"><span>Attach local video</span><input type="file" accept="video/*" disabled={!asset} onChange={e => {
          const f = e.target.files?.[0]; if (f && asset) attach(asset.id, f); e.target.value = ''
        }} /></label>
        {asset && <Button onClick={loadUrl}>Load referenced URL</Button>}
        <Button onClick={() => asset && setVideoForm(asset)} disabled={!asset}>Edit reference</Button>
      </div>
      {source && <video ref={video} key={source} src={source} controls playsInline className="replay-video"
        onLoadedMetadata={e => {
          const d = e.currentTarget.duration
          if (Number.isFinite(d) && d > 0) setMediaDuration(d)
          e.currentTarget.playbackRate = speed
          e.currentTarget.currentTime = clampTime(time, Number.isFinite(d) ? d : 0)
        }} onTimeUpdate={e => setTime(clampTime(e.currentTarget.currentTime, replay.durationSeconds))}
        onError={() => setMediaError('Video could not be played. Check the file format or URL.')} />}
      {!source && <p className="data-caption">Attach a local file or explicitly load a video URL to play it. Files must be reattached after reload.</p>}
      {mediaError && <p role="alert" className="form-error">{mediaError}</p>}
      <div className="roster-toolbar"><Field label="Playback speed"><select value={speed} onChange={e => {
        const s = Number(e.target.value); setSpeed(s); if (video.current) video.current.playbackRate = s
      }}>{[.25, .5, .75, 1, 1.25, 1.5, 2].map(s => <option key={s} value={s}>{s}×</option>)}</select></Field>
        <span>{formatTime(time)} / {formatTime(replay.durationSeconds)}</span></div>
      <div className="replay-track">
        {replay.annotations.map(a => <button key={a.id} className={'timeline-mark ' + (a.kind === 'bookmark' ? 'bookmark' : '')}
          style={{ left: (a.timeSeconds / replay.durationSeconds * 100) + '%' }}
          aria-label={'Seek to ' + a.text + ' at ' + formatTime(a.timeSeconds)} title={a.text + ' · ' + formatTime(a.timeSeconds)}
          onClick={() => seek(a.timeSeconds)} />)}
      </div>
      <input className="replay-timeline" aria-label="Replay timeline" type="range" min="0" max={replay.durationSeconds} step=".001"
        value={clampTime(time, replay.durationSeconds)} onChange={e => seek(Number(e.target.value))} />
      {mediaDuration > 0 && Math.abs(mediaDuration-replay.durationSeconds) > .5 && <div className="data-warning">
        Media duration is {formatTime(mediaDuration)}. <Button onClick={() => void execute({ type: 'put_replay', replay: { ...replay, durationSeconds: mediaDuration } })
          .catch((e: unknown) => notify(String(e), 'error'))}>Use media duration</Button></div>}
      <div className="panel-heading"><h3>Timeline entries</h3><Button onClick={() => setEntry('new')}>Add entry at playhead</Button></div>
      {[...replay.annotations].sort((a,b) => a.timeSeconds-b.timeSeconds).map(a => <div className="library-row recovery-row" key={a.id}>
        <Button onClick={() => seek(a.timeSeconds)}>{formatTime(a.timeSeconds)}</Button>
        <span className="row-main"><strong>{a.kind ?? 'note'} · {a.text}</strong><small>
          {a.phaseId && project.strategies.flatMap(s => s.phases).find(p => p.id === a.phaseId)?.name}
          {a.screenshotReference && ' · Screenshot: ' + a.screenshotReference}</small></span>
        <Button onClick={() => setEntry(a)}>Edit</Button><Button onClick={() => {
          if (window.confirm('Remove this entry?')) void execute({ type: 'put_replay', replay: { ...replay, annotations: replay.annotations.filter(x => x.id !== a.id) } })
            .catch((e: unknown) => notify(String(e), 'error'))
        }}>Remove</Button></div>)}
    </Panel>}
    <Panel><div className="panel-heading"><h2>Video references</h2></div>
      {(project.externalVideos ?? []).map(v => <div className="library-row recovery-row" key={v.id}><span className="row-main"><strong>{v.name}</strong><small>{v.location}</small></span>
        <Button onClick={() => setVideoForm(v)}>Edit reference</Button></div>)}</Panel>
    {videoForm && <VideoForm video={videoForm === 'new' ? undefined : videoForm} close={() => setVideoForm(null)} saved={attach} />}
    {replayForm && <ReplayForm project={project} replay={replayForm === 'new' ? undefined : replayForm} close={() => setReplayForm(null)} saved={switchReplay} />}
    {entry && replay && <AnnotationForm project={project} annotation={entry === 'new' ? undefined : entry} time={time}
      duration={replay.durationSeconds} close={() => setEntry(null)} save={saveEntry} />}
  </>
}
