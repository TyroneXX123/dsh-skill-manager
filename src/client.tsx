import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { CatalogSkill } from './catalog.ts';
import type { ManagedSkill } from './store.ts';

const slot = 'settings.section';
interface ClientContext {
  slots: {
    inject(name: typeof slot, register: () => unknown): void;
    register(options: { name: typeof slot; id: string; order: number; label: string }, render: typeof SkillSearch): unknown;
  };
}
type Search = { phase: 'idle' | 'loading' | 'error' } | { phase: 'results'; skills: CatalogSkill[] };
type Management = 'install' | 'check-update' | 'update' | 'uninstall';
type UpdateCheck = { available: boolean; installedHash: string; snapshotHash: string };

export const inject = ['slots'];

export function apply(ctx: ClientContext): void {
  ctx.slots.inject(slot, () => ctx.slots.register({
    name: slot,
    id: 'dsh-skill-manager',
    order: 80,
    label: '技能管理',
  }, SkillSearch));
}

function SkillSearch() {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState<Search>({ phase: 'idle' });
  const [installed, setInstalled] = useState<ManagedSkill[] | null>(null);
  const [installedReadError, setInstalledReadError] = useState(false);
  const [busy, setBusy] = useState<{ id: string; action: Management } | null>(null);
  const [checks, setChecks] = useState<Record<string, UpdateCheck | undefined>>({});
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const active = useRef<AbortController | null>(null);
  const activeList = useRef<AbortController | null>(null);

  async function refreshInstalled() {
    activeList.current?.abort();
    const request = new AbortController();
    activeList.current = request;
    setInstalledReadError(false);
    try {
      const response = await fetch(endpoint('managed'), { signal: request.signal });
      if (!response.ok) throw new Error('Installed skills unavailable');
      const { skills } = await response.json() as { skills: ManagedSkill[] };
      if (!request.signal.aborted) setInstalled(skills);
    } catch {
      if (!request.signal.aborted) setInstalledReadError(true);
    }
  }

  useEffect(() => {
    void refreshInstalled();
    return () => {
      active.current?.abort();
      activeList.current?.abort();
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2) return;
    active.current?.abort();
    const request = new AbortController();
    active.current = request;
    setSearch({ phase: 'loading' });
    try {
      const url = endpoint('search');
      url.searchParams.set('q', term);
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) throw new Error('Search unavailable');
      const { skills } = await response.json() as { skills: CatalogSkill[] };
      if (active.current === request) setSearch({ phase: 'results', skills });
    } catch {
      if (!request.signal.aborted && active.current === request) setSearch({ phase: 'error' });
    }
  }

  async function install(skill: CatalogSkill) {
    if (busy !== null) return;
    setBusy({ id: skill.id, action: 'install' });
    setNotice(null);
    const request = (overwriteHash?: string) => post('install', { id: skill.id, overwriteHash });
    try {
      let response = await request();
      if (response.status === 409) {
        const payload = await response.clone().json() as { error?: string; installed?: ManagedSkill };
        if (payload.error === 'already-installed' && payload.installed) {
          if (!window.confirm(`「${skill.name}」已安装。要用 Skills.sh 的快照覆盖本机文件吗？`)) return;
          response = await request(payload.installed.hash);
        }
      }
      const payload = await response.json() as { error?: string; installed?: ManagedSkill };
      if (!response.ok) {
        setNotice({ text: actionError('安装', payload.error), error: true });
        return;
      }
      setChecks((current) => ({ ...current, [skill.id]: undefined }));
      setNotice({ text: `已安装「${payload.installed?.name ?? skill.name}」。` });
      await refreshInstalled();
    } catch {
      setNotice({ text: '安装请求失败，请重试。', error: true });
    } finally {
      setBusy(null);
    }
  }

  async function manage(skill: ManagedSkill, action: Exclude<Management, 'install'>) {
    if (busy !== null) return;
    const check = checks[skill.id];
    if (action === 'update' && (!check?.available || check.installedHash !== skill.hash)) return;
    const labels = { 'check-update': '检查更新', update: '更新', uninstall: '卸载' };
    const label = labels[action];
    if (action !== 'check-update' && !window.confirm(`确认${label}「${skill.name}」？`)) return;
    setBusy({ id: skill.id, action });
    setNotice(null);
    try {
      const url = endpoint('check-update');
      url.searchParams.set('id', skill.id);
      const response = action === 'check-update' ? await fetch(url) : await post(action, {
        id: skill.id, confirmed: true, installedHash: skill.hash, snapshotHash: check?.snapshotHash,
      });
      if (!response.ok) {
        const { error } = await response.json() as { error?: string };
        setChecks((current) => ({ ...current, [skill.id]: undefined }));
        setNotice({ text: actionError(label, error), error: true });
        if (error === 'install-changed' || error === 'not-installed') await refreshInstalled();
        return;
      }
      if (action === 'check-update') {
        const info = await response.json() as UpdateCheck;
        if (info.installedHash !== skill.hash) await refreshInstalled();
        setChecks((current) => ({ ...current, [skill.id]: info }));
        return;
      }
      setChecks((current) => ({ ...current, [skill.id]: undefined }));
      setNotice({ text: `已${label}「${skill.name}」。` });
      await refreshInstalled();
    } catch {
      setNotice({ text: `${label}请求失败，请重试。`, error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="dsh-skill-market">
      <style>{styles}</style>
      <h2>技能管理</h2>
      <form onSubmit={submit}>
        <label htmlFor="dsh-skill-query">搜索 Skills.sh</label>
        <div className="dsh-skill-search-row">
          <input id="dsh-skill-query" type="search" value={query} maxLength={150}
            placeholder="输入关键词" onChange={(event) => setQuery(event.currentTarget.value)} />
          <button type="submit" disabled={query.trim().length < 2}>搜索</button>
        </div>
      </form>
      {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      <div aria-live="polite" aria-busy={search.phase === 'loading'}>
        {search.phase === 'loading' && <p>正在搜索…</p>}
        {search.phase === 'error' && <p role="alert">暂时无法连接 Skills.sh，请重试。</p>}
        {search.phase === 'results' && (
          search.skills.length === 0 ? <p>没有找到匹配的技能。</p> : (
            <ul className="dsh-skill-results">
              {search.skills.map((skill) => (
                <li key={skill.id}>
                  <h3><a href={skill.url} target="_blank" rel="noreferrer">{skill.name}</a></h3>
                  <p>{skill.description ?? '暂无简介'}</p>
                  <small>{skill.source} · {skill.installs.toLocaleString()} 次安装</small>
                  <button className="dsh-skill-action" type="button" disabled={busy !== null} onClick={() => void install(skill)}>
                    {busy?.id === skill.id && busy.action === 'install' ? '正在安装…'
                      : installed?.some((item) => item.id === skill.id) ? '重新安装' : '安装'}
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
      </div>
      <section className="dsh-skill-local" aria-label="已安装的技能" aria-busy={installed === null && !installedReadError}>
        <h3>已安装</h3>
        {installedReadError ? <p role="alert">读取已安装技能失败。 <button type="button" onClick={() => void refreshInstalled()}>重试</button></p>
          : installed === null ? <p>正在读取…</p>
          : installed.length === 0 ? <p>还没有通过本插件安装的技能。</p>
          : <ul className="dsh-skill-results">{installed.map((skill) => (
            <li key={skill.id}>
              <strong>{skill.name}</strong><p>{skill.description ?? '暂无简介'}</p><small>{skill.id}</small>
              <div className="dsh-skill-manage">
                <button className="dsh-skill-action" type="button" disabled={busy !== null} onClick={() => void manage(skill, 'check-update')}>
                  {busy?.id === skill.id && busy.action === 'check-update' ? '正在检查…' : '检查更新'}
                </button>
                {checks[skill.id]?.available && (
                  <button className="dsh-skill-action" type="button" disabled={busy !== null} onClick={() => void manage(skill, 'update')}>
                    {busy?.id === skill.id && busy.action === 'update' ? '正在更新…' : '应用更新'}
                  </button>
                )}
                <button className="dsh-skill-action" type="button" disabled={busy !== null} onClick={() => void manage(skill, 'uninstall')}>
                  {busy?.id === skill.id && busy.action === 'uninstall' ? '正在卸载…' : '卸载'}
                </button>
                {checks[skill.id] && <small role="status">{checks[skill.id]?.available ? '有可用更新' : '已是最新版本'}</small>}
              </div>
            </li>
          ))}</ul>}
      </section>
    </section>
  );
}

function endpoint(path: string): URL {
  return new URL(`api/dsh-skill-manager/${path}`, document.baseURI);
}

function post(path: string, body: object): Promise<Response> {
  return fetch(endpoint(path), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function actionError(action: string, code?: string): string {
  if (code === 'name-conflict') return '本机已有同名技能，安装已取消。';
  if (code === 'source-unavailable') return 'Skills.sh 找不到该技能的可用快照。';
  if (code === 'unsafe-path' || code === 'invalid-skill') return '技能快照不符合 DSH 安装要求。';
  if (code === 'install-changed') return '本机安装状态已变化，请重新确认。';
  if (code === 'upstream-changed') return 'Skills.sh 的版本已变化，请重新检查后再更新。';
  if (code === 'not-installed') return '本机找不到这项受管技能。';
  if (code === 'unavailable') return '暂时无法连接 Skills.sh，请重试。';
  return `${action}失败，请重试。`;
}

const styles = `
  .dsh-skill-market { padding: 20px; max-width: 52rem; }
  .dsh-skill-market h2 { font-size: 1.35rem; margin: 0 0 1.1rem; }
  .dsh-skill-market form { display: grid; gap: .5rem; }
  .dsh-skill-search-row { display: flex; gap: .6rem; }
  .dsh-skill-search-row input { flex: 1; min-width: 0; }
  .dsh-skill-search-row :is(input, button), .dsh-skill-action {
    font: inherit; color: inherit; background: transparent; border: 1px solid currentColor;
    border-radius: .5rem; padding: .55rem .75rem;
  }
  .dsh-skill-search-row button, .dsh-skill-action { cursor: pointer; }
  .dsh-skill-search-row button:disabled, .dsh-skill-action:disabled { cursor: default; opacity: .45; }
  .dsh-skill-action { margin-left: .8rem; }
  .dsh-skill-manage { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; margin-top: .6rem; }
  .dsh-skill-manage .dsh-skill-action { margin-left: 0; }
  .dsh-skill-local { margin-top: 1.6rem; }
  .dsh-skill-results { list-style: none; margin: 1rem 0 0; padding: 0; }
  .dsh-skill-results li { border-top: 1px solid color-mix(in srgb, currentColor 16%, transparent); padding: .8rem 0; }
  .dsh-skill-results h3 { font-size: 1rem; margin: 0; overflow-wrap: anywhere; }
  .dsh-skill-results p { margin: .35rem 0; overflow-wrap: anywhere; }
  .dsh-skill-results small { opacity: .75; }
`;
