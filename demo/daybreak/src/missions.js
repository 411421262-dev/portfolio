// Original campaign: six story missions written as generator scripts,
// plus outposts and intel collectibles for free roam.
import * as THREE from 'three';
import { LOC, riverX } from './layout.js';

const V = (x, z, y = 0) => new THREE.Vector3(x, y, z);

export const SPEAKERS = {
  hawke: { name: '霍克上尉', cls: 'ally', pitch: 0.75, rate: 1.05 },
  vera: { name: '莫羅下士', cls: 'ally', pitch: 1.35, rate: 1.1 },
  hq: { name: '瞭望塔', cls: 'hq', pitch: 0.95, rate: 1.12 },
  mira: { name: '米拉博士', cls: '', pitch: 1.25, rate: 1.0 },
  vahl: { name: '康拉德・瓦爾', cls: 'enemy', pitch: 0.5, rate: 0.9 },
  radio: { name: '敵軍無線電', cls: 'enemy', pitch: 0.8, rate: 1.15 },
  pilot: { name: '飛鷹-6', cls: 'hq', pitch: 1.0, rate: 1.15 },
};

// ------------------------------------------------------------------ script helpers
function* wait(s) { let t = 0; while (t < s) t += yield; }
function* until(fn) { while (!fn()) yield; }
function* talk(G, lines) { G.queueLines(lines); while (G.talking()) yield; }

function* goTo(G, pos, r, text, label, also = null) {
  G.setObjective(text);
  G.setMarkers([{ pos, label }]);
  while (G.player.pos.distanceTo(V(pos.x, pos.z, G.player.pos.y)) > r && !(also && also())) yield;
  G.setMarkers([]);
}

function* clear(G, enc, text, left = 0, showLast = 3) {
  G.setObjective(text);
  while (enc.alive() > left) {
    const n = enc.alive();
    G.objSub(`剩餘敵人：${n}`);
    if (n <= showLast) G.setMarkers(enc.soldiers.filter((s) => s.alive).map((s) => ({ pos: s.pos, label: '', kind: 'kill', h: 2.2 })));
    else G.setMarkers([]);
    yield;
  }
  G.objSub('');
  G.setMarkers([]);
}

function* interact(G, pos, text, prompt, hold = 1.5, label = '') {
  G.setObjective(text);
  let done = false;
  const it = G.addInteract({ pos, radius: 2.4, text: prompt, hold, onUse: () => { done = true; } });
  G.setMarkers([{ pos, label: label || prompt }]);
  while (!done) yield;
  G.removeInteract(it);
  G.setMarkers([]);
}

// Several objectives active at once; finishes when all are done, in any order.
function* together(G, title, tasks) {
  while (!tasks.every((t) => t.done())) {
    G.setObjective(title);
    G.objSub(tasks.map((t) => `${t.done() ? '✔' : '□'} ${typeof t.label === 'function' ? t.label() : t.label}`).join('　'));
    G.setMarkers(tasks.filter((t) => !t.done()).flatMap((t) => (t.markers ? t.markers() : [])));
    yield;
  }
  G.objSub('');
  G.setMarkers([]);
}
function useTask(G, pos, prompt, hold, label, onUse = null) {
  const t = { ok: false, label };
  t.it = G.addInteract({ pos, radius: 2.4, text: prompt, hold, onUse: () => { t.ok = true; if (onUse) onUse(); } });
  t.done = () => t.ok;
  t.markers = () => [{ pos, label }];
  return t;
}
function clearTask(enc, label, left = 0) {
  return {
    label: () => (enc.alive() <= left ? label : `${label}（剩 ${enc.alive()}）`),
    done: () => enc.alive() <= left,
    markers: () => (enc.alive() <= 3 ? enc.soldiers.filter((s) => s.alive).map((s) => ({ pos: s.pos, label: '', kind: 'kill', h: 2.2 })) : []),
  };
}

function ring(cx, cz, n, r0, r1, types, extra = {}) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.6;
    const r = r0 + Math.random() * (r1 - r0);
    out.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, type: types[i % types.length], ...extra });
  }
  return out;
}

// ------------------------------------------------------------------ missions
export const MISSIONS = [
  {
    id: 'm1', num: '任務 01', title: '落地', en: 'BOOTS ON THE GROUND',
    date: '第一天 · 06:40', place: '前進基地「獵戶座」→ 科爾薩村', time: 6.7, overcast: 0.1, rain: 0,
    brief: '2031 年 10 月。前私人軍事公司「瓦塔集團」（VANTA）在指揮官康拉德・瓦爾的帶領下叛變，佔領了卡瓦爾半島，並從北方軍事研究所奪走代號「雷鳴」的電磁脈衝彈頭。\n\n一旦引爆，整個沿海地區的電網、醫院與通訊將在瞬間癱瘓，數十萬平民會陷入黑暗。\n\n聯合特遣隊「渡鴉」已秘密進駐半島南端的前進基地「獵戶座」。你的第一項任務：與霍克上尉、莫羅下士一同拔除科爾薩村的敵軍檢查站，取得瓦塔集團的通訊情報。',
    objs: ['肅清檢查站與村內敵軍', '下載指揮帳篷中的筆電資料', '（兩項目標可依任意順序完成）'],
    loadout: ['k4', 'p17'], insert: { x: 292, z: 292, yaw: 0.48 }, target: LOC.korsa,
    *script(G) {
      const W = G.world;
      const specs = [
        { x: 262, z: 248, type: 'rifleman' }, { x: 268, z: 257, type: 'rifleman', crouch: true }, { x: 257, z: 262, type: 'smg' },
        { x: 200, z: 240, y: W.spots.korsaTower.y, type: 'rifleman', static: true },
        { x: 222, z: 216, type: 'rifleman' }, { x: 233, z: 213, type: 'lmg' }, { x: 218, z: 222, type: 'rifleman' },
        { x: 245, z: 205, type: 'rifleman', patrol: [[245, 205], [205, 200], [200, 238], [242, 244]] },
        { x: 190, z: 216, type: 'shotgun' }, { x: 250, z: 228, type: 'rifleman' }, { x: 212, z: 252, type: 'smg' },
      ];
      const enc = G.encounter('korsa', specs).spawn();
      G.introCard(['第一天 — 06:40', '卡瓦爾半島 · 科爾薩村外圍', '中士「渡鴉-3」', '聯合特遣隊「渡鴉」']);
      G.queueLines([
        ['hawke', '檢查站就在前面。瓦塔的筆電在村子中央的指揮帳篷裡。'],
        ['vera', '大約十來個敵人。先搶資料還是先清場，你決定。'],
      ]);
      G.checkpoint();
      const lap = useTask(G, W.spots.korsaLaptop.pos, '下載筆電資料', 2.0, '下載指揮帳篷的筆電資料', () => {
        W.spots.korsaLaptop.screen.material.color.set(0xff5a4a);
        G.hud.toast('筆電資料已下載', 200);
        G.checkpoint();
      });
      yield* together(G, '突襲科爾薩村', [clearTask(enc, '肅清敵軍'), lap]);
      yield* talk(G, [
        ['vera', '資料下載完成……他們在半島上架了三座干擾塔，難怪我們的衛星和無人機全都是雜訊。'],
        ['hq', '渡鴉，這裡是瞭望塔。幹得好。在干擾塔拆除之前，我們等於是瞎子。'],
        ['hawke', '收到，瞭望塔。我們會把它們一座一座拆掉。'],
      ]);
    },
  },
  {
    id: 'm2', num: '任務 02', title: '斷訊', en: 'BLACKOUT',
    date: '第一天 · 13:30', place: '西嶺 · 維斯塔鎮 · 東丘', time: 13.5, overcast: 0.25, rain: 0,
    brief: '瓦塔集團在半島上架設了三座訊號干擾塔，讓聯軍的衛星與無人機完全失明。\n\n三座塔分別位於西嶺、被佔領的維斯塔鎮中心，以及東丘。每座塔都有守衛。在塔基安置炸藥並撤離到安全距離。\n\n順序由你決定。半島很大——建議善用車輛。拆除全部干擾塔後，瞭望塔的無人機將能即時標示敵軍位置。',
    objs: ['摧毀西嶺干擾塔', '摧毀維斯塔鎮干擾塔', '摧毀東丘干擾塔'],
    loadout: ['k4', 'p17'], insert: { x: 300, z: 88, yaw: -0.29 }, target: LOC.j3,
    *script(G) {
      const W = G.world;
      const keys = ['j1', 'j2', 'j3'];
      const encs = {};
      for (const k of keys) {
        const l = LOC[k];
        const n = k === 'j2' ? 8 : 6;
        const specs = ring(l.x, l.z, n, 6, 20, k === 'j2' ? ['rifleman', 'smg', 'rifleman', 'lmg', 'shotgun'] : ['rifleman', 'rifleman', 'smg', 'lmg']);
        if (k === 'j2') specs.push({ x: W.spots.churchTop.x, z: W.spots.churchTop.z, y: W.spots.churchTop.y, type: 'sniper', static: true });
        encs[k] = G.encounter('jam-' + k, specs).spawn();
      }
      G.introCard(['第一天 — 13:30', '卡瓦爾半島', '目標：三座訊號干擾塔']);
      G.queueLines([
        ['hq', '三座干擾塔的座標已經傳到你們的地圖上。拆掉它們，我們就能把眼睛找回來。'],
        ['hawke', '按順序或分頭都行，但別在一處逗留太久。動作快。'],
      ]);
      G.checkpoint();
      let done = 0;
      const pending = new Set(keys);
      const its = {};
      for (const k of keys) {
        const j = W.jammers[k];
        its[k] = G.addInteract({ pos: j.pos, radius: 2.6, text: '安置 C4 炸藥', hold: 2.2, onUse: () => {
          G.removeInteract(its[k]);
          j.planted = true;
          G.audio.mech('plant');
          G.hud.hint('炸藥已安置——立刻遠離！', 3);
          G.say('vera', '炸藥安置完成，八秒後起爆！');
          G.after(8, () => {
            G.combat.explode(j.pos.clone().setY(j.pos.y + 1), 9, 300, G.playerEntity, 2.2);
            j.destroyed = true;
            G.coll.remove(j.colBox);
            done++;
            pending.delete(k);
            G.hud.toast(`${LOC[k].name} 已摧毀`, 500);
            G.addXP(500);
          });
        } });
      }
      while (done < 3) {
        G.setObjective(`摧毀訊號干擾塔（${done}/3）`);
        G.setMarkers([...pending].filter((k) => !W.jammers[k].planted).map((k) => ({ pos: W.jammers[k].pos, label: LOC[k].name })));
        const before = done;
        yield;
        if (done !== before) {
          G.checkpoint();
          if (done === 1) G.say('hq', '第一座塔訊號消失。繼續保持。');
          if (done === 2) G.say('hawke', '只剩最後一座了。');
        }
      }
      G.setMarkers([]);
      G.state.uav = true;
      yield* wait(2);
      yield* talk(G, [
        ['hq', '干擾解除，無人機上線。從現在起，你們的小地圖會顯示敵軍位置。'],
        ['hq', '另外，我們攔截到瓦塔的通訊。他們抓了一位叫米拉・科瓦奇的工程師，關在哈爾登農莊。'],
        ['vera', '科瓦奇……她參與過「雷鳴」的設計。'],
        ['hawke', '那她就是我們找到彈頭的鑰匙。'],
      ]);
    },
  },
  {
    id: 'm3', num: '任務 03', title: '線人', en: 'THE INFORMANT',
    date: '第一天 · 18:40', place: '哈爾登農莊', time: 18.3, overcast: 0.15, rain: 0,
    brief: '米拉・科瓦奇博士是「雷鳴」彈頭的設計者之一，目前被瓦塔集團囚禁在半島東北方的哈爾登農莊。\n\n肅清農莊守軍，找到博士並解開她的束縛。瓦塔一定會派出援軍——守住陣地，直到撤離直升機「飛鷹-6」抵達，然後護送博士登機。\n\n黃昏時分視線將會變差，注意側翼。',
    objs: ['肅清哈爾登農莊、救出米拉博士（任意順序）', '堅守至撤離直升機抵達', '護送博士登機'],
    loadout: ['k4', 'p17'], insert: { x: 338, z: -72, yaw: -0.5 }, target: LOC.farm,
    *script(G) {
      const W = G.world;
      const specs = [
        ...ring(370, -130, 9, 8, 30, ['rifleman', 'smg', 'rifleman', 'shotgun', 'lmg', 'rifleman']),
        { x: 392, z: -95, type: 'rifleman' }, { x: 350, z: -150, type: 'rifleman', patrol: [[350, -150], [400, -160], [410, -100], [345, -100]] },
      ];
      const enc = G.encounter('farm', specs).spawn();
      const mira = G.spawnCivilian(W.spots.mira, '米拉博士');
      G.introCard(['第一天 — 18:40', '哈爾登農莊', '目標：米拉・科瓦奇博士']);
      G.queueLines([['hawke', '農莊就在前面。博士被關在穀倉裡——小心火力，別打到她。']]);
      G.checkpoint();
      const free = useTask(G, mira.pos.clone(), '解開束縛', 2.0, '救出米拉博士', () => {
        mira.escort = true; mira.isStatic = false;
        G.say('mira', '你們是……聯軍？謝天謝地！');
        G.checkpoint();
      });
      yield* together(G, '突襲哈爾登農莊', [clearTask(enc, '肅清守軍'), free]);
      yield* talk(G, [
        ['mira', '聽著，瓦爾要啟動「雷鳴」。運輸清單在薩倫港的倉庫裡——上面寫著彈頭的真正去向。'],
        ['hawke', '到了直升機上再說。瞭望塔，我們找到包裹了，請求撤離。'],
        ['hq', '飛鷹-6 已經起飛，預計九十秒抵達。瓦塔的援軍正從北面和東面逼近，守住！'],
      ]);
      G.checkpoint();
      const centers = [V(375, -215), V(460, -120), V(300, -170), V(440, -200)];
      let total = 90;
      const waves = [];
      let wi = 0;
      const deaths0 = G.deaths;
      let t = 0;
      G.setObjective('堅守陣地，保護米拉博士');
      while (t < total) {
        const dt = yield;
        t += dt;
        if (G.deaths !== deaths0 && t > 10) { /* keep going after respawn */ }
        G.hud.setTimer(total - t);
        if (wi < 3 && t > wi * 26 + 4) {
          const c = centers[wi % centers.length];
          waves.push(G.spawnWave(c, 5 + wi, ['rifleman', 'smg', 'rifleman', 'shotgun', 'lmg']));
          if (wi === 0) G.say('vera', '北面有動靜！');
          if (wi === 1) G.say('hawke', '東面又來一批！');
          if (wi === 2) G.say('vera', '他們開來的人越來越多了！');
          wi++;
        }
        const alive = waves.reduce((a, w) => a + w.alive(), 0);
        G.objSub(`撤離倒數 · 敵人：${alive}`);
      }
      G.hud.setTimer(null);
      const lz = W.spots.farmLZ;
      const heli = G.spawnHeli({ x: 520, z: 60, y: 60, team: 'ally' });
      G.say('pilot', '飛鷹-6 抵達，正在降落，清出降落區！');
      heli.flyPath([[460, 50, -40], [lz.x + 10, lz.y + 25, lz.z + 10], [lz.x, lz.y + 6, lz.z], [lz.x, lz.y + 0.1, lz.z]], 28);
      yield* until(() => heli.mode === 'hover');
      G.setObjective('護送米拉博士登上直升機');
      G.setMarkers([{ pos: lz, label: '直升機' }]);
      yield* until(() => G.player.pos.distanceTo(lz) < 8 && mira.pos.distanceTo(lz) < 10);
      G.setMarkers([]);
      mira.remove(); mira.alive = false;
      G.say('pilot', '包裹已上機！祝你們好運，渡鴉。');
      heli.flyPath([[lz.x, lz.y + 25, lz.z], [500, 80, 300], [900, 120, 700]], 32, (h) => { h.group.visible = false; h.alive = false; G.coll.remove(h.box); G.audio.setRotor('heli' + h.id, h.pos, false); });
      for (const w of waves) for (const s of w.soldiers) if (s.alive) s.enterCombat(G.playerEntity, G.player.pos);
      yield* wait(4);
      yield* talk(G, [
        ['hq', '博士已安全。她說運輸清單在薩倫港的倉庫裡。'],
        ['hawke', '今晚就去。我們摸黑進去。'],
      ]);
    },
  },
  {
    id: 'm4', num: '任務 04', title: '暗港', en: 'DARK HARBOR',
    date: '第二天 · 01:30', place: '薩倫港', time: 1.5, overcast: 0.3, rain: 0,
    brief: '根據科瓦奇博士的情報，「雷鳴」的運輸清單存放在薩倫港。港口是瓦塔集團的補給樞紐，夜間仍有大量巡邏。\n\n這次你配備了消音步槍與夜視鏡（按 N 開關）。盡量保持隱密——一旦警報響起，敵軍援兵會從公路方向湧入。\n\n在兩座倉庫和港務辦公室中找到三份運輸清單。',
    objs: ['潛入薩倫港', '取得三份運輸清單（倉庫 ×2、辦公室）', '（建議）避免觸發警報'],
    loadout: ['k4s', 'p17'], insert: { x: -318, z: 72, yaw: 1.43 }, target: LOC.port,
    *script(G) {
      const W = G.world;
      const specs = [
        { x: -430, z: 40, type: 'rifleman', patrol: [[-430, 40], [-430, 125], [-380, 128], [-380, 40]] },
        { x: -400, z: 5, type: 'rifleman', patrol: [[-400, 5], [-350, 5], [-350, 80], [-400, 80]] },
        { x: -455, z: 0, type: 'smg', patrol: [[-455, 0], [-455, 130], [-440, 140]] },
        { x: -365, z: 115, type: 'rifleman', patrol: [[-365, 115], [-360, 30], [-420, 60]] },
        { x: -425, z: 22, type: 'rifleman' }, { x: -415, z: 15, type: 'smg' },
        { x: -425, z: 104, type: 'rifleman' }, { x: -412, z: 110, type: 'shotgun' },
        { x: -372, z: 5, type: 'rifleman' }, { x: -375, z: 62, type: 'lmg' },
        { x: -445, z: 60, type: 'rifleman' }, { x: -350, z: 135, type: 'rifleman' },
        { x: -340, z: -5, type: 'smg' }, { x: -470, z: 75, type: 'rifleman' },
      ];
      const enc = G.encounter('port', specs).spawn();
      G.introCard(['第二天 — 01:30', '薩倫港', '瓦塔集團補給港']);
      G.queueLines([
        ['hawke', '夜視鏡準備好——按 N。我們用消音武器，別讓他們拉警報。'],
        ['vera', '清單應該在兩座倉庫和港務辦公室裡。我在你的地圖上標出來了。'],
      ]);
      G.checkpoint();
      let alarm = false;
      let reinforced = false;
      const docs = W.spots.portIntel.map((l) => ({ l, got: false }));
      const its = docs.map((d, i) => G.addInteract({ pos: d.l.pos, radius: 2.4, text: '下載運輸清單', hold: 2.5, onUse: () => {
        d.got = true; G.removeInteract(its[i]); d.l.screen.material.color.set(0xff5a4a);
        G.audio.mech('pickup'); G.hud.toast('取得運輸清單', 250); G.addXP(250); G.checkpoint();
      } }));
      let alarmT = 0;
      while (docs.some((d) => !d.got)) {
        const dt = yield;
        const got = docs.filter((d) => d.got).length;
        G.setObjective(`取得運輸清單（${got}/3）`);
        G.objSub(alarm ? '警報已觸發！' : '保持隱密');
        G.setMarkers(docs.filter((d) => !d.got).map((d) => ({ pos: d.l.pos, label: '運輸清單' })));
        if (!alarm && enc.alerted) {
          alarm = true;
          G.say('radio', '入侵者！港口有入侵者！拉響警報！');
          G.hud.callout('警報已觸發');
        }
        if (alarm && !reinforced) {
          alarmT += dt;
          if (alarmT > 20) {
            reinforced = true;
            G.say('vera', '公路上有車燈——是他們的援兵！');
            G.spawnWave(V(-320, 75), 6, ['rifleman', 'smg', 'shotgun']);
          }
        }
      }
      G.setMarkers([]);
      G.objSub('');
      yield* talk(G, [
        ['vera', '三份清單都到手了……等等。清單上寫，彈頭今天清晨經由納拉橋運送，由裝甲車隊護送。'],
        ['hawke', '那我們就在橋上攔下他們。瞭望塔，申請反裝甲武器。'],
        ['hq', '已批准。火箭筒會空投到納拉橋西岸。睡一下吧，渡鴉，天亮就行動。'],
      ]);
    },
  },
  {
    id: 'm5', num: '任務 05', title: '鋼鐵之雨', en: 'STEEL RAIN',
    date: '第二天 · 05:50', place: '納拉橋', time: 5.85, overcast: 0.35, rain: 0,
    brief: '截獲的運輸清單顯示，「雷鳴」彈頭將於清晨由瓦塔裝甲車隊護送，經過納拉橋。\n\n你已帶著 RK-7 火箭筒在橋頭西端就位，車隊即將出現。車隊包含兩輛八輪裝甲車與一輛運兵卡車——裝甲車只怕火箭與爆炸物，一般子彈無效。身後的空投箱可以補充火箭彈。\n\n摧毀整支車隊，然後檢查貨物。',
    objs: ['摧毀裝甲車隊（裝甲車 ×2、卡車 ×1）', '檢查運輸卡車', '（空投箱可無限補充火箭彈）'],
    loadout: ['k4', 'rk7'], insert: { x: riverX(-60) - 40, z: -57, yaw: -Math.PI / 2 }, target: LOC.nara,
    *script(G) {
      const W = G.world;
      const bx = riverX(-60);
      const cache = V(bx - 47, -50);
      const crate = G.spawnCrate(cache, '火箭筒空投箱');
      G.introCard(['第二天 — 05:50', '納拉橋', '目標：瓦塔裝甲車隊']);
      G.addInteract({ pos: crate.pos, radius: 2.4, text: '補充火箭彈', hold: 0.8, repeat: true, onUse: () => {
        let w = G.weapons.slots.find((q) => q && q.id === 'rk7');
        if (!w) { G.weapons.give(1, 'rk7'); w = G.weapons.slots[1]; }
        w.reserve = 5; w.mag = 1;
        G.audio.mech('pickup'); G.hud.toast('火箭彈已補滿');
      } });
      if (G.weapons.slots[1] && G.weapons.slots[1].id === 'rk7') { G.weapons.slots[1].reserve = 5; G.weapons.equip(1, true); }
      G.hud.hint('按 1 / 2 切換主武器與火箭筒', 4);
      G.checkpoint();
      G.queueLines([['vera', '車隊出現了——東邊，兩輛裝甲車加一輛卡車。等他們上橋再開火！']]);
      const path = [[300, -118], [260, -112], [160, -82], [bx + 34, -60], [bx - 34, -60], [10, -40], [-40, 30]];
      const convoy = [];
      let destroyed = 0;
      const mk = (kind) => {
        const v = G.spawnArmored({ x: 330, z: -122, yaw: Math.PI / 2 + 0.1, kind, path: path.slice(), speed: 6 });
        v.onDestroyed = () => { destroyed++; G.hud.toast(kind === 'apc' ? '裝甲車已摧毀' : '卡車已摧毀', 400); G.addXP(400); };
        convoy.push(v);
      };
      mk('apc'); yield* wait(3.4); mk('truck'); yield* wait(3.4); mk('apc');
      let halted = false;
      let dism = null;
      const halt = () => {
        if (halted) return;
        halted = true;
        for (const v of convoy) { v.stopped = true; }
        G.say('hawke', '開火！開火！打裝甲車！');
        const truck = convoy[1];
        const specs = ring(truck.pos.x, truck.pos.z, 6, 3, 6, ['rifleman', 'smg', 'rifleman', 'lmg']);
        dism = G.encounter('convoy', specs).spawn();
        dism.alert(G.playerEntity, G.player.pos);
      };
      for (const v of convoy) { v.onContact = () => { if (v.pos.x < bx + 10) halt(); }; }
      G.setObjective('摧毀裝甲車隊（0/3）');
      while (destroyed < 3) {
        yield;
        if (!halted && (convoy[0].pos.x < bx + 2 || convoy.some((v) => v.hp < v.maxHp) || G.player.pos.distanceTo(convoy[0].pos) < 35)) halt();
        G.setObjective(`摧毀裝甲車隊（${destroyed}/3）`);
        G.setMarkers(convoy.filter((v) => v.alive).map((v) => ({ pos: v.pos, label: v.kind === 'apc' ? '裝甲車' : '卡車', kind: 'kill', h: 3.5 })));
        G.objSub(dism ? `步兵：${dism.alive()}` : '等待車隊上橋');
      }
      G.setMarkers([]);
      G.checkpoint();
      if (dism && dism.alive() > 0) yield* clear(G, dism, '肅清殘餘步兵');
      const truck = convoy[1];
      yield* goTo(G, truck.pos.clone(), 6, '檢查運輸卡車殘骸', '卡車');
      yield* talk(G, [
        ['hawke', '……空的。卡車是空的！'],
        ['vera', '這是誘餌。彈頭根本不在車隊裡。'],
        ['hq', '渡鴉，衛星熱影像顯示凱索要塞有異常能量讀數。他們打算在要塞裡就地啟動「雷鳴」。'],
        ['hawke', '那就去凱索。結束這一切。'],
      ]);
    },
  },
  {
    id: 'm6', num: '任務 06', title: '最後倒數', en: 'ZERO HOUR',
    date: '第二天 · 09:10', place: '凱索要塞', time: 9.2, overcast: 0.85, rain: 1,
    brief: '「雷鳴」彈頭就在凱索要塞——瓦塔集團在北方山區的總部。康拉德・瓦爾打算在要塞內啟動彈頭。\n\n炸開要塞大門，突破庭院防線，擊斃瓦爾，並在彈頭啟動前完成拆除。要塞配有塔樓狙擊手與武裝直升機——要塞門外與庭院都有火箭筒補給箱。\n\n暴風雨會掩護你的接近，但也會掩護他們。這是最後一戰。',
    objs: ['抵達凱索要塞', '炸開要塞大門', '肅清庭院並擊落武裝直升機', '擊斃康拉德・瓦爾', '解除「雷鳴」彈頭'],
    loadout: ['k4', 'p17'], insert: { x: -15, z: -302, yaw: 0.16 }, target: LOC.fort,
    *script(G) {
      const W = G.world;
      const c = LOC.fort;
      const gate = W.spots.fortGate;
      G.introCard(['第二天 — 09:10', '凱索要塞', '瓦塔集團總部']);
      const outer = G.encounter('fort-outer', [
        ...ring(c.x, c.z + 75, 5, 4, 18, ['rifleman', 'smg', 'rifleman']),
        { x: c.x - 10, z: c.z + 62, type: 'lmg' },
      ]).spawn();
      const towers = W.spots.fortTowers.map((p) => ({ x: p.x, z: p.z, y: p.y, type: 'sniper', static: true }));
      const yard = G.encounter('fort-yard', [
        ...towers,
        ...ring(c.x, c.z + 10, 12, 8, 36, ['rifleman', 'smg', 'rifleman', 'lmg', 'shotgun', 'rifleman']),
      ]).spawn();
      const rpg = G.spawnCrate(W.spots.fortRPG, '火箭筒補給');
      G.addInteract({ pos: rpg.pos, radius: 2.4, text: '拿取 RK-7 火箭筒（補充彈藥）', hold: 0.8, repeat: true, onUse: () => {
        if (!G.weapons.slots.some((w) => w && w.id === 'rk7')) { G.weapons.give(1, 'rk7'); G.weapons.equip(1); }
        const w = G.weapons.slots.find((q) => q && q.id === 'rk7'); w.reserve = 5; w.mag = 1;
        G.audio.mech('pickup'); G.hud.toast('火箭彈已補滿');
      } });
      G.queueLines([
        ['hawke', '暴風雨會掩護我們接近。上山的路只有一條，注意塔樓上的狙擊手。'],
        ['hq', '渡鴉，能量讀數正在上升。你們沒有多少時間了。'],
      ]);
      G.checkpoint();
      let breached = false;
      const charge = useTask(G, gate.pos, '安置破門炸藥', 2.5, '炸開要塞大門');
      while (!charge.done()) {
        yield;
        G.setObjective('炸開要塞大門');
        G.objSub(outer.alive() ? `外圍守軍：${outer.alive()}（可略過）` : '外圍已肅清');
        G.setMarkers([{ pos: gate.pos, label: '大門' }]);
      }
      G.setMarkers([]);
      G.objSub('');
      G.say('vera', '破門炸藥就位——退後！');
      yield* wait(5);
      G.combat.explode(gate.pos.clone().setY(gate.pos.y + 1.5), 10, 300, G.playerEntity, 2.5);
      G.scene.remove(gate.mesh);
      G.coll.remove(gate.box);
      gate.open = true; breached = true;
      yard.alert(G.playerEntity, G.player.pos);
      G.checkpoint();
      G.queueLines([['hawke', '大門開了！衝進去！']]);
      let heli = null;
      let heliDown = false;
      G.after(15, () => {
        heli = G.spawnHeli({ x: c.x, z: c.z - 300, y: 140, team: 'enemy', hp: 1400, mode: 'orbit', orbit: { x: c.x, z: c.z + 20, r: 75, alt: 38 }, cruise: 26 });
        heli.onDestroyed = () => { heliDown = true; G.hud.toast('武裝直升機已擊落', 800); G.addXP(800); G.say('hawke', '直升機被打下來了！漂亮！'); };
        G.say('vera', '敵方武裝直升機！用火箭筒——補給箱在大門外！');
      });
      while (yard.alive() > 2 || !heliDown) {
        yield;
        const n = yard.alive();
        G.setObjective(heli && !heliDown ? '肅清庭院並擊落武裝直升機' : '肅清要塞庭院');
        G.objSub(`剩餘敵人：${n}${heli && !heliDown ? ' · 直升機仍在空中' : ''}`);
        const mk = [];
        if (heli && !heliDown) mk.push({ pos: heli.pos, label: '武裝直升機', kind: 'kill', h: 0 });
        if (n <= 3) for (const s of yard.soldiers) if (s.alive) mk.push({ pos: s.pos, label: '', kind: 'kill', h: 2.2 });
        G.setMarkers(mk);
      }
      G.setMarkers([]);
      G.objSub('');
      G.checkpoint();
      yield* talk(G, [
        ['vahl', '渡鴉……我知道你們是誰。你們以為阻止了我，就能拯救這片土地？'],
        ['vahl', '這座半島早就被你們的政府遺棄了。「雷鳴」只是讓所有人看清這一點。'],
        ['hawke', '他在指揮所裡！把他揪出來！'],
      ]);
      const hqPos = W.spots.hqIntel;
      const boss = G.encounter('boss', [
        { x: hqPos.x, z: hqPos.z, type: 'boss', name: '康拉德・瓦爾' },
        ...ring(hqPos.x, hqPos.z + 8, 4, 3, 8, ['shotgun', 'smg', 'rifleman', 'lmg']),
      ]).spawn();
      boss.alert(G.playerEntity, G.player.pos);
      const vahl = boss.soldiers[0];
      while (vahl.alive) {
        yield;
        G.setObjective('擊斃康拉德・瓦爾');
        G.objSub(`瓦爾 護甲：${Math.max(0, Math.round((vahl.hp / vahl.maxHp) * 100))}%`);
        G.setMarkers([{ pos: vahl.pos, label: '康拉德・瓦爾', kind: 'kill', h: 2.4 }]);
      }
      G.setMarkers([]);
      G.objSub('');
      yield* talk(G, [
        ['vahl', '……你們……太遲了。倒數……已經開始了……'],
        ['hq', '能量讀數急遽上升！渡鴉，彈頭已經啟動，你們只剩兩分半鐘！'],
      ]);
      G.checkpoint();
      const wh = W.spots.warhead;
      const dev = G.spawnWarhead(wh);
      const LIMIT = 150;
      let left = LIMIT;
      let defused = false;
      let deaths = G.deaths;
      const it = G.addInteract({ pos: wh.clone().setY(wh.y + 0.8), radius: 2.6, text: '拆除「雷鳴」彈頭', hold: 7, onUse: () => { defused = true; } });
      let wave = 0;
      while (!defused) {
        const dt = yield;
        if (G.deaths !== deaths) { deaths = G.deaths; left = LIMIT; }
        left -= dt;
        G.hud.setTimer(Math.max(0, left));
        G.setObjective('解除「雷鳴」彈頭');
        G.setMarkers([{ pos: wh, label: '雷鳴彈頭', h: 1.6 }]);
        dev.update(dt, left);
        if (wave === 0 && left < LIMIT - 20) { wave++; G.spawnWave(V(c.x, c.z - 10), 5, ['rifleman', 'smg', 'shotgun']); G.say('vera', '更多敵人從營房衝出來了！'); }
        if (wave === 1 && left < LIMIT - 70) { wave++; G.spawnWave(V(c.x + 20, c.z + 20), 5, ['rifleman', 'lmg', 'smg']); }
        if (left <= 0) {
          G.hud.setTimer(null);
          G.failMission('「雷鳴」已經引爆。沿海地區陷入一片黑暗。', '時間就是一切——下次更快一點。');
          left = LIMIT;
          yield* wait(0.5);
        }
      }
      G.removeInteract(it);
      G.hud.setTimer(null);
      G.setMarkers([]);
      dev.disarm();
      G.addXP(2000);
      yield* talk(G, [
        ['vera', '……讀數歸零了。彈頭解除了！'],
        ['hq', '確認「雷鳴」已失效。渡鴉……你們做到了。'],
        ['hawke', '收到，瞭望塔。渡鴉小隊……回家了。'],
      ]);
      G.state.finale = true;
    },
  },
];

// ------------------------------------------------------------------ outposts (free roam)
export function outpostSpecs(G, key) {
  const o = G.world.outposts[key];
  const c = o.center;
  const specs = ring(c.x, c.z, 6, 5, 22, ['rifleman', 'smg', 'rifleman', 'lmg', 'shotgun', 'rifleman']);
  specs.push({ x: o.towerTop.x, z: o.towerTop.z, y: o.towerTop.y, type: key === 'radar' || key === 'quarry' ? 'sniper' : 'rifleman', static: true });
  return specs;
}

export const DEATH_QUOTES = [
  ['掩體不是用來躲的，是用來活下去的。', '— 霍克上尉'],
  ['在戰場上，最危險的往往不是你看見的敵人。', '— 莫羅下士'],
  ['手榴彈落地的聲音，是你最後一次聽見的警告。', '— 渡鴉小隊訓練手冊'],
  ['衝刺時無法射擊。先找掩體，再找目標。', '— 戰術提示'],
  ['畫面邊緣發紅時就退回掩體，生命值會自動恢復。', '— 戰術提示'],
  ['勇氣不是沒有恐懼，而是即使害怕也繼續前進。', '— 佚名'],
  ['蹲下能提升射擊精準度，也能讓你更難被發現。', '— 戰術提示'],
  ['沒有任何計畫能在與敵人第一次接觸後完整存活。', '— 軍事格言'],
];
