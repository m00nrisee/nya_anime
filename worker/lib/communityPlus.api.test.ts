import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createD1 } from '../test/d1';
import { cleanTierList, fmtTimecode, longestStreak, parseTimecode, periodBounds, weekKey } from '../../shared/communityPlus';

const NOW = Math.floor(Date.now() / 1000);
const card = (id: number) => ({ id, url: 'a-' + id, title: 'Тайтл ' + id, poster: 'https://static.yani.tv/p.webp', year: 2026, kind: 'ТВ', kindAlias: 'tv', status: null, statusAlias: 'released', rating: null, genres: [], episodes: { count: 12, aired: 12, next: null, prev: null } });
vi.mock('./yani', async (orig) => ({ ...(await orig<typeof import('./yani')>()), getAnime: async (id: string | number) => card(Number(id)) }));
const { default: worker } = await import('../index');

let D1: ReturnType<typeof createD1>;
const env = () => ({ DB: D1 }) as any;
const exec = { waitUntil() {} } as any;
async function call(path: string, opts: { method?: string; as?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = {};
  if (opts.as) headers.cookie = 'nya_s=' + opts.as;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request('https://nya.test' + path, { method: opts.method ?? 'GET', headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined }), env(), exec);
  return { status: res.status, data: (await res.json()) as any };
}
function user(login: string, opts: { profile?: boolean; age?: number; role?: string } = {}) {
  const id = Number(D1.db.prepare("INSERT INTO users (login, name, pass_hash, pass_salt, role, created_at) VALUES (?, ?, 'x', 'x', ?, ?)").run(login, login, opts.role ?? 'user', NOW - (opts.age ?? 10 * 86400)).lastInsertRowid);
  D1.db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run('tok-' + login, id, NOW + 86400);
  if (opts.profile !== false) D1.db.prepare('INSERT INTO social_profiles (user_id, handle, display_name, enabled, updated_at) VALUES (?, ?, ?, 1, ?)').run(id, login, login.toUpperCase(), NOW);
  return { id, tok: 'tok-' + login };
}
beforeEach(() => { D1 = createD1(); });

describe('чистые функции', () => {
  it('таймкоды', () => {
    expect(fmtTimecode(754)).toBe('12:34');
    expect(fmtTimecode(3723)).toBe('1:02:03');
    expect(parseTimecode('12:34')).toBe(754);
    expect(parseTimecode('1:02:03')).toBe(3723);
    expect(parseTimecode('12:75')).toBeNull();
    expect(parseTimecode('abc')).toBeNull();
  });
  it('периоды и серии дней', () => {
    expect(weekKey(Date.UTC(2026, 11, 19))).toBe('2026-W51');
    expect(weekKey(Date.UTC(2027, 0, 1))).toBe('2026-W53');
    const m = periodBounds('month', Date.UTC(2026, 11, 19, 12) / 1000, 5 * 3600);
    expect(m.key).toBe('2026-12');
    expect(m.from).toBe(Date.UTC(2026, 11, 1) / 1000 - 5 * 3600);
    expect(longestStreak(['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06'])).toBe(3);
  });
  it('тир-лист: проверка и чистка', () => {
    const d = cleanTierList({ tiers: [{ label: ' S ', color: '#FF0000', items: [{ id: 1, url: 'a-1', title: 'A', poster: 'https://evil.example/x.png' }, { id: 1, url: 'a-1', title: 'dup' }] }] });
    expect(d.tiers[0]).toMatchObject({ label: 'S', color: '#ff0000' });
    expect(d.tiers[0].items).toEqual([{ id: 1, url: 'a-1', title: 'A', poster: null }]);
    expect(() => cleanTierList({ tiers: [] })).toThrow();
  });
});

describe('сообщество+', () => {
  it('комментарий с таймкодом: только у корня с серией', async () => {
    const a = user('alice');
    const c = await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'вот тут!', episode: 3, timecode: 754 } });
    expect(c.status).toBe(200);
    expect(c.data.comment.timecode).toBe(754);
    const r = await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'ответ', parentId: c.data.comment.id, timecode: 10 } });
    expect(r.data.comment.timecode).toBeNull();
    const g = await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'без серии', timecode: 10 } });
    expect(g.data.comment.timecode).toBeNull();
    expect((await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'плохой', episode: 1, timecode: -5 } })).status).toBe(400);
  });

  it('реакции к моменту: только просмотренные серии, сводка по моменту', async () => {
    const a = user('alice'), b = user('bob');
    D1.db.prepare("INSERT INTO entries (user_id, anime_id, status, episode, title, url, updated_at) VALUES (?, 5, 'watching', 4, 'T', 'a-5', ?)").run(a.id, NOW);
    D1.db.prepare("INSERT INTO entries (user_id, anime_id, status, episode, title, url, updated_at) VALUES (?, 5, 'completed', 12, 'T', 'a-5', ?)").run(b.id, NOW);
    expect((await call('/api/anime/5/moments', { method: 'PUT', as: a.tok, body: { episode: 7, sec: 100, emoji: '😭' } })).status).toBe(403);
    expect((await call('/api/anime/5/moments', { method: 'PUT', as: a.tok, body: { episode: 3, sec: 104, emoji: '😭' } })).data.sec).toBe(100);
    await call('/api/anime/5/moments', { method: 'PUT', as: b.tok, body: { episode: 3, sec: 101, emoji: '😭' } });
    expect((await call('/api/anime/5/moments', { method: 'PUT', as: b.tok, body: { episode: 3, sec: 1, emoji: '💩' } })).status).toBe(400);
    const m = (await call('/api/anime/5/moments?episode=3', { as: a.tok })).data;
    expect(m.items).toEqual([{ sec: 100, total: 2, top: '😭', counts: { '😭': 2 }, mine: '😭' }]);
    await call('/api/anime/5/moments', { method: 'PUT', as: a.tok, body: { episode: 3, sec: 100, emoji: null } });
    expect((await call('/api/anime/5/moments?episode=3')).data.items[0].total).toBe(1);
  });

  it('обсуждаемые моменты: время из комментариев к серии, по шагу момента', async () => {
    const a = user('alice'), b = user('bob');
    await call('/api/anime/5/comments', { method: 'POST', as: a.tok, body: { body: 'на 20:12 мурашки', episode: 3, timecode: 1212 } });
    await call('/api/anime/5/comments', { method: 'POST', as: b.tok, body: { body: '20:15 вот это поворот', episode: 3, timecode: 1215 } });
    await call('/api/anime/5/comments', { method: 'POST', as: b.tok, body: { body: 'другая серия', episode: 4, timecode: 60 } });
    const m = (await call('/api/anime/5/moments?episode=3')).data;
    expect(m.talk).toEqual([{ sec: 1210, n: 2 }]);
  });

  it('комната: хост управляет, гость читает и пишет в чат', async () => {
    const h = user('host'), g = user('guest'), np = user('noprof', { profile: false });
    expect((await call('/api/rooms', { method: 'POST', as: np.tok, body: { animeId: 5, episode: 2 } })).status).toBe(403);
    const { code } = (await call('/api/rooms', { method: 'POST', as: h.tok, body: { animeId: 5, episode: 2 } })).data;
    expect(code).toMatch(/^[a-z0-9]{8}$/);
    expect((await call(`/api/rooms/${code}/messages`, { method: 'POST', as: g.tok, body: { body: 'привет' } })).status).toBe(403);
    const r = (await call(`/api/rooms/${code}`, { as: g.tok })).data;
    expect(r).toMatchObject({ host: false, closed: false, anime: { id: 5 }, state: { episode: 2, playing: false, position: 0 } });
    expect(r.members).toHaveLength(2);
    expect((await call(`/api/rooms/${code}/state`, { method: 'PUT', as: g.tok, body: { playing: true } })).status).toBe(403);
    const s = (await call(`/api/rooms/${code}/state`, { method: 'PUT', as: h.tok, body: { playing: true, position: 61.27 } })).data.state;
    expect(s).toMatchObject({ episode: 2, playing: true, position: 61.3 });
    expect((await call(`/api/rooms/${code}/messages`, { method: 'POST', as: g.tok, body: { body: 'привет' } })).status).toBe(200);
    const after = (await call(`/api/rooms/${code}`, { as: h.tok })).data;
    expect(after.messages.map((m: any) => m.body)).toEqual(['привет']);
    expect((await call(`/api/rooms/${code}?after=${after.messages[0].id}`, { as: h.tok })).data.messages).toEqual([]);
    await call(`/api/rooms/${code}/close`, { method: 'POST', as: h.tok });
    expect((await call(`/api/rooms/${code}`, { as: g.tok })).data.closed).toBe(true);
    expect((await call(`/api/rooms/${code}/messages`, { method: 'POST', as: g.tok, body: { body: 'ещё' } })).status).toBe(410);
  });

  it('общая пауза: только поставивший её может продолжить; запрос виден ему', async () => {
    const h = user('host'), g = user('guest'), o = user('other');
    const { code } = (await call('/api/rooms', { method: 'POST', as: h.tok, body: { animeId: 5, episode: 2 } })).data;
    const path = '/api/rooms/' + code;
    const state = (as: string, body: unknown) => call(path + '/state', { as, body, method: 'PUT' });
    const request = (as: string, body: unknown = {}) => call(path + '/resume-request', { as, body, method: 'POST' });
    await call(path, { as: g.tok });
    const start = await state(h.tok, { playing: true, position: 60 });
    expect(start.status).toBe(200);
    expect((await state(o.tok, { playing: false })).status).toBe(403);
    expect((await request(o.tok)).status).toBe(403);
    const p = await state(g.tok, { playing: false, position: 9000, expectedStateAt: start.data.state.stateAt });
    expect(p.status).toBe(200);
    expect(p.data.state.position).toBeLessThan(65);
    expect(p.data.pause).toMatchObject({ canResume: true, byMe: true, requested: false });
    expect((await state(h.tok, { playing: true })).status).toBe(403);
    expect((await state(h.tok, { episode: 3, playing: false })).status).toBe(403);
    expect((await state(h.tok, { playing: false })).status).toBe(403);
    expect((await request(g.tok)).status).toBe(409);
    expect((await request(h.tok, { expectedStateAt: start.data.state.stateAt })).status).toBe(409);
    expect((await request(h.tok)).data.pause).toMatchObject({ requested: true, requestByMe: true, canResume: false });
    expect((await request(h.tok)).status).toBe(200);
    expect((await call(path, { as: g.tok })).data.pause).toMatchObject({ requested: true, byMe: true });
    expect((await state(g.tok, { playing: true, episode: 3 })).status).toBe(403);
    const resumed = await state(g.tok, { playing: true, position: 1500 });
    expect(resumed.data.state.position).toBe(p.data.state.position);
    expect(resumed.data.pause.requested).toBe(false);
    expect((await state(h.tok, { playing: false, expectedStateAt: p.data.state.stateAt })).status).toBe(409);
    const hostPause = await state(h.tok, { playing: false });
    expect(hostPause.status).toBe(200);
    expect((await state(g.tok, { playing: true })).status).toBe(403);
    expect((await request(g.tok)).status).toBe(200);
    expect((await call(path, { as: h.tok })).data.pause.requested).toBe(true);
    await call(path + '/close', { method: 'POST', as: h.tok });
    expect((await request(g.tok)).status).toBe(410);
    expect((await state(h.tok, { playing: true })).status).toBe(410);
  });

  it('автоматическое ожидание нескольких участников не снимается первым готовым', async () => {
    const h=user('host'), g=user('guest'), o=user('other'), x=user('outsider');
    const {code}=(await call('/api/rooms',{method:'POST',as:h.tok,body:{animeId:5,episode:2}})).data;
    const path='/api/rooms/'+code;
    await call(path,{as:g.tok});await call(path,{as:o.tok});
    const state=(as:string,body:unknown)=>call(path+'/state',{method:'PUT',as,body});
    const wait=(as:string,waiting:boolean,expectedStateAt:number,episode=2)=>call(path+'/wait',{method:'PUT',as,body:{waiting,episode,expectedStateAt}});
    const start=(await state(h.tok,{playing:true,position:60})).data.state;
    expect((await wait(x.tok,true,start.stateAt)).status).toBe(403);
    expect((await wait(g.tok,true,start.stateAt,3)).status).toBe(400);
    const first=await wait(g.tok,true,start.stateAt);
    expect(first.status).toBe(200);
    expect(first.data.state).toMatchObject({playing:false,position:60});
    expect(first.data.waiting).toEqual({count:1,byMe:true});
    expect((await wait(o.tok,true,start.stateAt)).data.waiting).toEqual({count:2,byMe:true});
    expect((await state(h.tok,{playing:true})).status).toBe(409);
    const request=(as:string)=>call(path+'/resume-request',{method:'POST',as,body:{expectedStateAt:first.data.state.stateAt}});
    expect((await request(x.tok)).status).toBe(403);
    expect((await request(g.tok)).status).toBe(409);
    expect((await request(h.tok)).data.pause).toMatchObject({requested:true,requestByMe:true,canResume:false});
    expect((await call(path,{as:o.tok})).data.pause).toMatchObject({requested:true,requestByMe:false,canResume:false});

    const current=first.data.state.stateAt;
    expect((await wait(g.tok,false,current)).data).toMatchObject({state:{playing:false},waiting:{count:1,byMe:false}});
    expect((await wait(o.tok,false,current)).data).toMatchObject({state:{playing:true,position:60},waiting:{count:0,byMe:false},pause:{requested:false}});
    expect((await wait(g.tok,true,start.stateAt)).status).toBe(409);
    const manual=await state(h.tok,{playing:false});
    expect((await wait(g.tok,true,manual.data.state.stateAt)).data).toMatchObject({state:{playing:false},waiting:{count:0}});
    expect((await state(g.tok,{playing:true})).status).toBe(403);
  });
  it('отключившийся участник не блокирует ожидание; список комнат доступен только своим', async () => {
    const h=user('host'), g=user('guest'), x=user('outsider');
    const {code}=(await call('/api/rooms',{method:'POST',as:h.tok,body:{animeId:5,episode:1}})).data;
    const path='/api/rooms/'+code;
    expect((await call('/api/rooms')).status).toBe(401);
    expect((await call('/api/rooms',{as:x.tok})).data.items).toEqual([]);
    expect((await call('/api/rooms',{as:h.tok})).data.items[0]).toMatchObject({code,host:true,episode:1});
    await call(path,{as:g.tok});
    expect((await call('/api/rooms',{as:g.tok})).data.items[0]).toMatchObject({code,host:false});
    const start=(await call(path+'/state',{method:'PUT',as:h.tok,body:{playing:true}})).data.state;
    await call(path+'/wait',{method:'PUT',as:g.tok,body:{waiting:true,episode:1,expectedStateAt:start.stateAt}});
    D1.db.prepare('UPDATE watch_room_members SET seen_at = ? WHERE user_id = ?').run(NOW-60,g.id);
    expect((await call(path,{as:h.tok})).data).toMatchObject({state:{playing:true},waiting:{count:0}});
    await call(path+'/close',{method:'POST',as:h.tok});
    expect((await call('/api/rooms',{as:g.tok})).data.items).toEqual([]);
  });

  it('приглашения в комнату: только взаимные друзья, доставка в уведомления без повторов', async () => {
    const h=user('host'), f=user('friend'), g=user('guest'), x=user('blocked'), y=user('disabled');
    const follow=(a:number,b:number)=>D1.db.prepare('INSERT INTO social_follows (follower_id,target_id,created_at) VALUES (?,?,?)').run(a,b,NOW);
    for(const u of [f,x,y]) { follow(h.id,u.id); follow(u.id,h.id); }
    follow(h.id,g.id);
    D1.db.prepare('INSERT INTO social_blocks (blocker_id,target_id,block_key,handle_at_block,name_at_block) VALUES (?,?,?,?,?)').run(x.id,h.id,'blocked-host','host','HOST');
    D1.db.prepare('UPDATE users SET notify_prefs = ? WHERE id = ?').run(JSON.stringify({types:{room_invite:false}}),y.id);
    const {code}=(await call('/api/rooms',{method:'POST',as:h.tok,body:{animeId:5,episode:2}})).data;
    const path='/api/rooms/'+code;
    const invite=(as:string,handle:string)=>call(path+'/invite',{as,method:'POST',body:{handle}});
    expect((await call(path+'/friends',{as:g.tok})).status).toBe(403);
    expect((await invite(g.tok,'host')).status).toBe(403);
    const friends=(await call(path+'/friends',{as:h.tok})).data.items;
    expect(friends.map((v:any)=>v.author.handle).sort()).toEqual(['disabled','friend']);
    expect((await invite(h.tok,'guest')).status).toBe(409);
    expect((await invite(h.tok,'blocked')).status).toBe(409);
    expect((await invite(h.tok,'disabled')).status).toBe(409);
    expect((await invite(h.tok,'friend')).status).toBe(200);
    expect((await invite(h.tok,'friend')).status).toBe(409);
    const notices=(await call('/api/notifications',{as:f.tok})).data.items;
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({kind:'room_invite',actor:{handle:'host'},data:{roomCode:code},anime:{title:'Тайтл 5'}});
    expect((await call('/api/notifications/fresh',{as:f.tok})).data.items[0]).toMatchObject({kind:'room_invite',roomCode:code});
    expect((await call(path+'/friends',{as:h.tok})).data.items.find((v:any)=>v.author.handle==='friend').invited).toBe(true);
    await call(path,{as:f.tok});
    expect((await call(path+'/friends',{as:h.tok})).data.items.find((v:any)=>v.author.handle==='friend').inRoom).toBe(true);
    await call(path+'/close',{method:'POST',as:h.tok});
    expect((await invite(h.tok,'friend')).status).toBe(410);
  });

  it('клубы: создание, вступление, записи с опросом, права', async () => {
    const o = user('owner'), m = user('member'), fresh = user('fresh', { age: 3600 });
    expect((await call('/api/clubs', { method: 'POST', as: fresh.tok, body: { name: 'Новички' } })).status).toBe(403);
    const { slug } = (await call('/api/clubs', { method: 'POST', as: o.tok, body: { name: 'Любители меха', about: 'Гандам и не только' } })).data;
    expect(slug).toMatch(/^lyubiteli-meha-[a-z0-9]{4}$/);
    expect((await call(`/api/clubs/${slug}/posts`, { method: 'POST', as: m.tok, body: { body: 'привет' } })).status).toBe(403);
    await call(`/api/clubs/${slug}/join`, { method: 'POST', as: m.tok });
    await call(`/api/clubs/${slug}/join`, { method: 'POST', as: m.tok });
    expect((await call(`/api/clubs/${slug}`, { as: m.tok })).data.club).toMatchObject({ members: 2, joined: true, role: 'member' });
    expect((await call(`/api/clubs/${slug}/posts`, { method: 'POST', as: m.tok, body: { body: 'опрос', poll: { question: 'Лучший?', options: ['A', 'a'] } } })).status).toBe(400);
    const p = (await call(`/api/clubs/${slug}/posts`, { method: 'POST', as: m.tok, body: { body: 'опрос', poll: { question: 'Лучший?', options: ['Гандам', 'Ева'] } } })).data;
    const list = (await call(`/api/clubs/${slug}/posts`, { as: o.tok })).data;
    expect(list.canModerate).toBe(true);
    const poll = list.items[0].poll;
    expect(poll).toMatchObject({ question: 'Лучший?', total: 0, voted: null });
    const v = (await call(`/api/polls/${poll.id}/vote`, { method: 'POST', as: o.tok, body: { option: 1 } })).data.poll;
    expect(v).toMatchObject({ total: 1, voted: 1 });
    expect(v.options[1].votes).toBe(1);
    expect((await call(`/api/polls/${poll.id}/vote`, { method: 'POST', as: o.tok, body: { option: 5 } })).status).toBe(400);
    expect((await call(`/api/clubs/${slug}/join`, { method: 'DELETE', as: o.tok })).status).toBe(400);
    expect((await call(`/api/clubs/${slug}`, { method: 'PUT', as: m.tok, body: { name: 'Чужое' } })).status).toBe(403);
    expect((await call(`/api/clubs/${slug}/posts/${p.id}`, { method: 'DELETE', as: o.tok })).status).toBe(200);
    expect((await call('/api/clubs?mine=1', { as: m.tok })).data.items).toHaveLength(1);
    expect((await call('/api/clubs?q=гандам')).data.items).toHaveLength(1);
    expect((await call(`/api/clubs/${slug}`, { method: 'DELETE', as: o.tok })).status).toBe(200);
    expect((await call(`/api/clubs/${slug}`)).status).toBe(404);
  });

  it('опрос в новости: только автор и только до первых голосов', async () => {
    const a = user('alice'), b = user('bob');
    const post = (await call('/api/news', { method: 'POST', as: a.tok, body: { title: 'Новость', body: 'Текст новости тут' } })).data.post;
    expect((await call(`/api/news/${post.id}/poll`, { method: 'PUT', as: b.tok, body: { poll: { question: 'Q', options: ['1', '2'] } } })).status).toBe(403);
    const poll = (await call(`/api/news/${post.id}/poll`, { method: 'PUT', as: a.tok, body: { poll: { question: 'Q', options: ['1', '2'] } } })).data.poll;
    await call(`/api/polls/${poll.id}/vote`, { method: 'POST', as: b.tok, body: { option: 0 } });
    expect((await call(`/api/news/${post.id}/poll`, { method: 'PUT', as: a.tok, body: { poll: { question: 'Q2', options: ['1', '2'] } } })).status).toBe(409);
    const all = (await call(`/api/polls?kind=news&ids=${post.id},999`, { as: b.tok })).data.items;
    expect(all[post.id]).toMatchObject({ total: 1, voted: 0 });
  });

  it('челленджи: прогресс и значок', async () => {
    const a = user('alice');
    const st = D1.db.prepare('INSERT INTO watch_log (user_id, anime_id, episode, at) VALUES (?, 5, ?, ?)');
    for (let i = 0; i < 3; i++) st.run(a.id, i + 1, NOW - 60 * i);
    D1.db.prepare("INSERT INTO entries (user_id, anime_id, status, episode, title, url, genres, completed_at, updated_at) VALUES (?, 5, 'completed', 12, 'T', 'a-5', ?, ?, ?)").run(a.id, JSON.stringify(['Драма', 'Комедия']), NOW, NOW);
    D1.db.prepare("INSERT INTO posts (user_id, title, body, kind, score, anime_id, created_at) VALUES (?, 'R', 'рецензия', 'review', 8, 5, ?)").run(a.id, NOW);
    const r = (await call('/api/challenges', { as: a.tok })).data;
    const by = Object.fromEntries(r.items.map((x: any) => [x.key, x]));
    expect(by.ep100).toMatchObject({ value: 3, done: false });
    expect(by.done3.value).toBe(1);
    expect(by.review1.done).toBe(true);
    expect(by.genres5.value).toBe(2);
    expect(by.streak7.value).toBe(1);
    expect(r.awards.map((x: any) => x.key)).toEqual(['review1']);
  });

  it('тир-листы: создание, просмотр, правка только своим', async () => {
    const a = user('alice'), b = user('bob');
    const data = { tiers: [{ label: 'S', color: '#ff5a6e', items: [{ id: 5, url: 'a-5', title: 'T5', poster: 'https://static.yani.tv/p.webp' }] }, { label: 'A', color: '#ffc94d', items: [] }] };
    const { id } = (await call('/api/tierlists', { method: 'POST', as: a.tok, body: { title: 'Мой топ', data } })).data;
    const t = (await call(`/api/tierlists/${id}`)).data.tierlist;
    expect(t).toMatchObject({ title: 'Мой топ', count: 1, mine: false, author: { handle: 'alice' } });
    expect((await call(`/api/tierlists/${id}`, { method: 'PUT', as: b.tok, body: { title: 'x', data } })).status).toBe(404);
    expect((await call('/api/tierlists')).data.items[0]).toMatchObject({ id, count: 1, covers: ['https://static.yani.tv/p.webp'] });
    expect((await call('/api/tierlists?mine=1', { as: b.tok })).data.items).toEqual([]);
    expect((await call('/api/tierlists', { method: 'POST', as: a.tok, body: { title: 'x', data: { tiers: [] } } })).status).toBe(400);
    expect((await call(`/api/tierlists/${id}`, { method: 'DELETE', as: a.tok })).status).toBe(200);
    expect((await call(`/api/tierlists/${id}`)).status).toBe(404);
  });
});
