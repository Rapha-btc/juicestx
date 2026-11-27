// stxer MAINNET-FORK harness for juice-sbtc-autoswap-v3 (contracts/pox-5) on the
// live markets-sbtc-stx-jing-v6-5 + swap-router-sbtc-stx-jing-v6-1 (live Zest pool
// u3, x = sBTC). Nothing is broadcast.
//
// v3 = v2 rebound to router v6-1, plus (c9dd550): ROUTER_SLACK_SATS u72 is also
// the dust line (DUST_SATS removed, bounty mwofjt42 #38 / #5) and router-swap's
// allowance is amount + 2 x min-x.
//
// Part A reruns the v2 harness (autoswap-v2-stxer.mjs, 72/72 on router v6)
// against v3, deployed from the EXACT repo bytes at its real name, driven by the
// live juice-pool-sbtc-signer (real propose + confirm, real pox-claim-rewards ->
// fund, real wrappers, finalize, pay). The only expectation changes: Zest pool u3
// exists now (x = sBTC, live dust bins only), and v6-1 walks sBTC sells upward.
//
// Parts B-E use test copies: pre = v3 at 9e03379 (slack u8, DUST_SATS u2, the
// long rebate allowance), fix = v3 at c9dd550 (HEAD). Each copy is the source with
// ONE line changed: POOL -> .tpool-juice, a 10-line fork-only driver whose
// get-admin is DEP and which funds a vault the way the pool does (as-contract
// sBTC transfer + fund). POOL-gated setters / splits / finish are sent from the
// driver's context (Eval in tpool-juice, contract-caller = the driver).
//   B  slack: small permissionless router-swap on the live (dust-only) Zest pool
//   C  #38: 5-sat leftover (inside pre's 3..8 window) and 50-sat leftover
//   D  #27-style refund: router-swap with a Jing partial whose market refund is
//      just over min-x (fork-only whale STX bid, like fastpool fixes-38-27)
//   E  Zest fills: an LP band on pool u3 (fork-only), then admin
//      router-swap-split-zest / -dia-zest with a Zest slice, and a smart router-swap
//
// FIXTURES (disclosed): PoX reward seed + pool notice clock + patience clock
// (Part A, as in v2); whale STX bid (D); LP band on pool u3 (E); per-copy
// window-blocks u0 and slippage-bps u300 on the Zest split copy (E, admin
// setters, real txs from the driver context).
//
// Run: STACKS_NODE=https://api.hiro.so node simulations/autoswap-v3-stxer.mjs
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), repo = resolve(here, '..');
const JING = process.env.JING_SRC ? resolve(process.env.JING_SRC, '..') : resolve(homedir(), 'projects/jing-contracts-v3');
const req = createRequire(resolve(JING, 'package.json'));
const { uintCV, intCV, tupleCV, stringAsciiCV, listCV, noneCV, deserializeCV, cvToString, ClarityVersion, makeUnsignedContractDeploy, PostConditionMode } = req('@stacks/transactions');
const { SimulationBuilder, submitSimulationSteps, getNonce, setSender, getSimulationResult } = req('stxer');
const { c32address } = req('c32check');
const C = await import(resolve(JING, 'simulations/_yg-loop-common.js'));
const { S, NODE, DEP, P_, check, must, show, call, retry, freshUpd, updCV, stxBal, setGroup, note, mk, WHALE, stxTransfer, sbtcTransfer } = C;

const MK = `${DEP}.markets-sbtc-stx-jing-v6-5`;
const ROUTER_NAME = 'swap-router-sbtc-stx-jing-v6-1', ROUTER = `${DEP}.${ROUTER_NAME}`;
const VAULT_NAME = 'juice-sbtc-autoswap-v3', V = `${DEP}.${VAULT_NAME}`;
const PL = `${DEP}.juice-pool-sbtc-signer`;
const ZPOOL = 'SP2NK9P261ZN3ZG2M1DS68PCJCRDFZVFMPYA6ZEST.clmm-pool-v1';
const ZROUTER = 'SP2NK9P261ZN3ZG2M1DS68PCJCRDFZVFMPYA6ZEST.clmm-router-v1';
const ZWSTX = 'SP1A27KFY4XERQCCRCARCYD1CC5N7M6688BSYADJ7.wstx';
const SBTC = 'SM3VDXK3WZZSA84XXFKAFAF15NNZX32CTSG82JFQ4.sbtc-token';
const WSTX = 'SM1793C4R5PZ4NS4VQ4WMP7SKKYVH8JZEWSZ9HCCR.token-stx-v-1-2';
const DONOR = 'SP2C7BCAP2NH3EYWCCVHJ6K0DMZBXDFKQ56KR7QN2'; // real sBTC holder
const STX_WHALE = process.env.STX_WHALE || 'SP1Z92MPDQEWZXW36VX71Q25HKF5K2EPCJ304F275';
const POX = 'SP000000000000000000002Q6VF78.pox-5';
const STRANGER = c32address(22, '5742a46e00000000000000000000000000000c6d');
const KEEPER = DEP, LP = mk(7);
const FUND = 100_000, CHUNK = 50_000;
const IMPL = '(impl-trait .juice-swap-vault-trait-v2.swap-vault-trait)';
const POOL_LINE = '(define-constant POOL .juice-pool-sbtc-signer)';
const TPOOL = 'tpool-juice', TP = `${DEP}.${TPOOL}`;
const UMAX = 340282366920938463463374607431768211455n;
const BID = BigInt(process.env.BID_USTX || '2000000000'); // 2,000 STX

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const sha512_256 = (s) => createHash('sha512-256').update(s).digest('hex');
const routerSrc = readFileSync(resolve(JING, `contracts/sbtc-stx/${ROUTER_NAME}.clar`), 'utf8');
// v3 bytes come from a commit, not the working tree (FIX_REF, default c9dd550)
const FIX_REF = process.env.FIX_REF || 'c9dd550';
const vaultSrc = execSync(`git show ${FIX_REF}:contracts/pox-5/${VAULT_NAME}.clar`, { cwd: repo, encoding: 'utf8' });
const preSrc = execSync(`git show 9e03379:contracts/pox-5/${VAULT_NAME}.clar`, { cwd: repo, encoding: 'utf8' });
if (vaultSrc.split(IMPL).length !== 2) throw new Error('vault impl-trait line not found exactly once');
const testCopy = (s) => { if (s.split(POOL_LINE).length !== 2) throw new Error('POOL line not found once'); return s.replace(POOL_LINE, `(define-constant POOL .${TPOOL})`); };
const tpoolSrc = `(use-trait vt '${DEP}.juice-swap-vault-trait-v2.swap-vault-trait)
(define-read-only (get-admin) '${DEP})
(define-public (fund-vault (v <vt>) (amount uint))
  (begin
    (try! (contract-call? '${SBTC} transfer amount tx-sender current-contract none))
    (as-contract? ((with-ft '${SBTC} "sbtc-token" amount))
      (try! (contract-call? v fund amount)))))
`;
const hashes = {
  [ROUTER_NAME]: { sha256: sha256(routerSrc), sha512_256: sha512_256(routerSrc) },
  [VAULT_NAME]: { sha256: sha256(vaultSrc), sha512_256: sha512_256(vaultSrc), commit: FIX_REF },
  [`${VAULT_NAME}@9e03379 (pre)`]: { sha256: sha256(preSrc) },
};
const urls = [];

const str = (hex) => cvToString(deserializeCV(hex));
async function evalS(cid, code) {
  const out = await retry(() => submitSimulationSteps(S.sid, { steps: [{ TenureExtend: { cause: 'Extended' } }, { Eval: [DEP, '', cid, code] }] }));
  const r = out.steps[1]?.Eval;
  return r && 'Ok' in r ? str(r.Ok) : `EVAL-ERR ${JSON.stringify(r?.Err ?? out.steps[1]).slice(0, 400)}`;
}
async function ev(label, cid, code, want) {
  const v = await evalS(cid, code);
  check(label, typeof want === 'function' ? want(v) : v === want, v);
  return v;
}
const cvString = (r) => { try { return show(r.res); } catch { return String(r.res); } };
async function tx(label, sender, cid, fn, args, want) {
  const r = await call(sender, cid, fn, args);
  const v = r.vm ? `ENGINE-ERR ${show(r.vm)}` : (r.res === null ? 'none' : cvString(r));
  check(label, typeof want === 'function' ? want(v, r) : v === want, v);
  return { ...r, v };
}
const isOk = (v) => v.startsWith('{"ok"');
const isErr = (n) => (v) => v === `{"err":"u${n}"}`;
const evOk = (v) => v.startsWith('(ok');
async function deploy(name, code, version) {
  const raw = await makeUnsignedContractDeploy({ contractName: name, codeBody: code, clarityVersion: version, nonce: await retry(() => getNonce(S.sid, DEP)), network: 'mainnet', publicKey: '', fee: 0, postConditionMode: PostConditionMode.Allow });
  setSender(raw, DEP);
  const out = await retry(() => submitSimulationSteps(S.sid, { steps: [{ Transaction: raw.serialize() }] }));
  const t = out.steps[0]?.Transaction;
  const okRes = t?.Ok && !t.Ok.vm_error && t.Ok.result && str(t.Ok.result).startsWith('(ok');
  return { ok: !!okRes, detail: JSON.stringify(t?.Ok?.vm_error ?? t?.Err ?? t).slice(0, 600) };
}
async function advance(n, secs = 1) {
  const out = await retry(() => submitSimulationSteps(S.sid, { steps: [{ AdvanceBlocks: { bitcoin_blocks: n, stacks_blocks_per_bitcoin: 1, bitcoin_interval_secs: secs } }] }));
  must(`advance ${n} burn block(s)`, !!out.steps[0]?.AdvanceBlocks?.Ok, JSON.stringify(out.steps[0]).slice(0, 300));
}
const hexUpd = () => '0x' + S.UPD.hex.replace(/^0x/, '');
// the router's swap print (smart or split) from a receipt, as a string
const routerPrint = (receipt) => {
  for (const e of (receipt?.events ?? []).map((x) => typeof x === 'string' ? JSON.parse(x) : x)) {
    if (e.contract_event?.contract_identifier !== ROUTER) continue;
    const s = str(e.contract_event.raw_value);
    if (s.includes('swap-sbtc-for-stx')) return s;
  }
  return '';
};
const field = (s, k) => { const m = s.match(new RegExp(`\\(${k} u(\\d+)\\)`)); return m ? BigInt(m[1]) : null; };
const bal = async (who) => BigInt((await evalS(SBTC, `(unwrap-panic (get-balance '${who}))`)).slice(1));
// POOL-gated vault call from the driver's context
const asDriver = (vid, fnArgs) => evalS(TP, `(contract-call? '${vid} ${fnArgs})`);
async function drv(label, vid, fnArgs, want) { const v = await asDriver(vid, fnArgs); check(label, typeof want === 'function' ? want(v) : v === want, v); return v; }
async function fundCopy(label, vid, sats) {
  await sbtcTransfer(DONOR, DEP, BigInt(sats));
  return tx(`${label}: fund ${sats} via the driver (as-contract transfer + fund)`, DEP, TP, 'fund-vault', [P_(vid), uintCV(sats)], `{"ok":"u${sats}"}`);
}

try {
  const b = SimulationBuilder.new({ stacksNodeAPI: NODE });
  if (process.env.FORK_BLOCK) b.useBlockHeight(Number(process.env.FORK_BLOCK));
  b.withSender(DEP).addEvalCode(ZPOOL, '(get-pool-count)');
  S.sid = await retry(() => b.run());
  urls.push(`https://stxer.xyz/simulations/mainnet/${S.sid}`);
  console.log(`View: ${urls[0]}`);
  const r0 = await retry(() => getSimulationResult(S.sid));
  const e0 = r0.steps?.[0]?.Result?.Eval;

  // ================= Part A: the v2 harness, on v3 =================
  setGroup('A preconditions');
  check('Zest clmm-pool-v1 get-pool-count >= u3 (pool u3 exists now)', e0 && 'Ok' in e0 && /^u([3-9]|\d\d+)$/.test(str(e0.Ok)), JSON.stringify(e0));
  await ev('Zest get-pool u3: x = sbtc-token, y = Zest wstx, bin step 100 (the v6-1 layout)', ZPOOL, '(get-pool u3)',
    (v) => v.includes(`(token-x ${SBTC})`) && v.includes(`(token-y ${ZWSTX})`) && v.includes('(bin-step u100)'));
  await ev('market v6-5 live and initialized (cycle > 0)', MK, '(get-current-cycle)', (v) => /^u[1-9]\d*$/.test(v));
  await ev(`router ${ROUTER_NAME} not on mainnet`, MK, `(is-err (contract-hash? '${ROUTER}))`, 'true');
  await ev(`${VAULT_NAME} not on mainnet`, MK, `(is-err (contract-hash? '${V}))`, 'true');
  const oldVault = (await evalS(PL, '(get-swap-vault)'));
  note(`live pool active vault at the fork: ${oldVault}`);
  check('live pool has an active vault (v1 or v2)', /\.juice-sbtc-autoswap(-v2)?$/.test(oldVault), oldVault);

  setGroup('A deploy');
  let d = await deploy(ROUTER_NAME, routerSrc, ClarityVersion.Clarity5);
  must(`deploy ${ROUTER_NAME} from exact jing-contracts-v3 bytes (Clarity 5)`, d.ok, d.detail);
  await ev('router hash on fork = sha512/256 of repo bytes', MK, `(contract-hash? '${ROUTER})`, `(ok 0x${hashes[ROUTER_NAME].sha512_256})`);
  await ev('router ZEST_POOL_ID = u3', ROUTER, 'ZEST_POOL_ID', 'u3');
  d = await deploy(VAULT_NAME, vaultSrc, ClarityVersion.Clarity6);
  must(`deploy ${VAULT_NAME} from the exact repo bytes at ${hashes[VAULT_NAME].commit} (impl-trait juice-swap-vault-trait-v2 accepted)`, d.ok, d.detail);
  await ev('vault hash on fork = sha512/256 of repo bytes', MK, `(contract-hash? '${V})`, `(ok 0x${hashes[VAULT_NAME].sha512_256})`);
  await ev('get-config: market v6-5, router v6-1, pool = live pool, maker-spread u1', V, '(get-config)',
    (v) => v.includes(`(market ${MK})`) && v.includes(`(router ${ROUTER})`) && v.includes(`(pool ${PL})`) && v.includes('(maker-spread-bps u1)'));
  await ev('v3 constants: ROUTER_SLACK_SATS u72', V, 'ROUTER_SLACK_SATS', 'u72');

  setGroup('A guards');
  await freshUpd(true);
  await tx('stranger cannot fund', STRANGER, V, 'fund', [uintCV(1)], isErr(16000));
  await tx('stranger cannot router-swap-split', STRANGER, V, 'router-swap-split', [uintCV(1), uintCV(0), uintCV(1), uintCV(0), uintCV(0), updCV()], isErr(16000));
  await tx('stranger cannot router-swap-split-dia', STRANGER, V, 'router-swap-split-dia', [uintCV(1), uintCV(1), uintCV(0), uintCV(0)], isErr(16000));
  await tx('pool admin (DEP) cannot call router-swap-split directly (pool only)', DEP, V, 'router-swap-split', [uintCV(1), uintCV(0), uintCV(1), uintCV(0), uintCV(0), updCV()], isErr(16000));
  await tx('reclaim blocked before a batch', STRANGER, V, 'jing-reclaim', [], isErr(16031));
  await tx('router-swap blocked before a batch', STRANGER, V, 'router-swap', [updCV()], isErr(16031));

  setGroup('A upgrade: live pool -> v3 (real propose + confirm, notice clock aged)');
  await tx('live pool rejects v3 as vault before the switch (u119)', DEP, PL, 'finalize-swap', [P_(V)], isErr(119));
  await tx('admin propose-swap-vault(v3)', DEP, PL, 'propose-swap-vault', [P_(V)], (v) => v === `{"ok":"${V}"}`);
  await tx('confirm before the notice ends is refused (u114)', DEP, PL, 'confirm-swap-vault', [P_(oldVault), P_(V)], isErr(114));
  await ev('FIXTURE: proposal height aged 4032 blocks (pool notice clock only)', PL, '(begin (var-set pending-swap-vault-height (- burn-block-height u4032)) true)', 'true');
  await tx(`admin confirm-swap-vault(${oldVault.split('.')[1]}, v3) after 4032 blocks`, DEP, PL, 'confirm-swap-vault', [P_(oldVault), P_(V)], (v) => v === `{"ok":"${V}"}`);
  await ev('pool active vault is v3', PL, '(get-swap-vault)', V);

  setGroup('A fund via the real pool claim (PoX reward fixture)');
  // the live pool claims each reward cycle at most once per distribution cycle
  // (u112): use the most recent reward cycle it can still claim now
  const cur = BigInt((await evalS(POX, '(current-pox-reward-cycle)')).slice(1));
  let cycle = null;
  for (let c = cur - 1n; c >= cur - 8n && cycle === null; c--) {
    const can = await evalS(PL, `(match (map-get? last-claim-dist-cycle u${c}) l (> (contract-call? POX5 current-distribution-cycle) l) true)`);
    if (can === 'true') cycle = c;
  }
  must('a reward cycle the live pool can claim now', cycle !== null, `current ${cur}`);
  const trn = BigInt((await evalS(PL, `(get-tranche-count u${cycle})`)).slice(1));
  note(`A: reward cycle u${cycle} (current u${cur}), tranche u${trn}`);
  let r = await call(DONOR, SBTC, 'transfer', [uintCV(FUND), P_(DONOR), P_(POX), noneCV()]);
  must(`real sBTC holder funds PoX with ${FUND} sats (earned-reward stand-in)`, !r.vm && r.res?.ok === true, show(r.res ?? r.vm));
  const key = `{reward-cycle: u${cycle}, bond-index: none, signer: '${PL}}`;
  await ev('FIXTURE: earned PoX reward and one staker (STRANGER)', POX, `(begin
(map-set signer-shares-staked-for-cycle ${key} u1)
(map-set signer-pending-staked-ustx-per-cycle {signer: '${PL}, cycle: u${cycle}} u1)
(map-set signer-rewards-per-token-settled-for-cycle ${key} (get-rewards-per-token-for-cycle u${cycle} none))
(map-set signer-unclaimed-rewards-for-cycle ${key} u${FUND})
(map-set staker-shares-staked-for-cycle {reward-cycle: u${cycle}, bond-index: none, signer: '${PL}, staker: '${STRANGER}} u1)
(var-set last-accounted-rewards-only (+ (var-get last-accounted-rewards-only) u${FUND}))
(try! (contract-call? '${PL} validate-stake! '${STRANGER} u${cycle} u1 u1 u0 false none))
(ok true))`, '(ok true)');
  await tx('public pool.pox-claim-rewards routes the reward into v3 (real fund)', STRANGER, PL, 'pox-claim-rewards', [listCV([]), uintCV(cycle), P_(V)], (v) => isOk(v) && v.includes(`"total-rewards":"u${FUND}"`));
  await ev('v3 batch clock open', V, '(get-clock)', (v) => v.includes('(window-open true)'));
  await ev('vault holds the reward', V, '(sbtc-balance)', `u${FUND}`);
  await freshUpd(true);
  await tx('router-swap forbidden during patience', STRANGER, V, 'router-swap', [updCV()], isErr(16031));
  r = await tx('stranger jing-place(update) on market v6-5', STRANGER, V, 'jing-place', [updCV()], (v) => isOk(v) && v.includes(`"amount":"u${FUND}"`));
  const pend = await evalS(MK, `(get-token-x-pending-deposit '${V})`);
  check('escrow / order carries spread-bps (some u1)', pend === 'none' || pend.includes('(spread-bps (some u1))'), pend);
  if (pend.startsWith('(some')) {
    await freshUpd(true);
    await tx('keeper settle-token-x-deposit(vault)', KEEPER, MK, 'settle-token-x-deposit', [P_(V), updCV(), P_(SBTC), stringAsciiCV('sbtc-token')], (v) => isOk(v));
  }
  const rest = await ev('vault on the market (resting or parked)', MK,
    `{ dep: (get-token-x-deposit (get-current-cycle) '${V}), parked: (get-token-x-parked '${V}), order: (get-token-x-order '${V}) }`, (v) => v.includes('(spread-bps (some u1))'));
  await ev('vault is not empty while its sBTC is on the market', V, '(is-empty)', 'false');
  await tx('cannot close while the reward is on the market', STRANGER, V, 'close-batch', [], (v) => !isOk(v));

  setGroup('A liquidation: router v6-1, live Zest pool (dust only)');
  await ev('FIXTURE: patience clock aged 288 blocks', V, '(begin (var-set batch-start (some (- burn-block-height u288))) (get-clock))', (v) => v.includes('(window-elapsed true)'));
  const back = await tx('reclaim from market v6-5', STRANGER, V, 'jing-reclaim', [], isOk);
  const bal0 = BigInt((await evalS(V, '(sbtc-balance)')).slice(1));
  check('reclaim returned all but at most the fills', bal0 > 0n && bal0 <= BigInt(FUND), `balance u${bal0}; ${back.v}; rest was ${rest}`);
  await tx(`admin pool.set-vault-max-chunk-sats u${CHUNK} (real wrapper)`, DEP, PL, 'set-vault-max-chunk-sats', [uintCV(CHUNK), P_(V)], '{"ok":true}');
  await freshUpd(true);
  r = await tx('router-swap (stranger): one full chunk through router v6-1', STRANGER, V, 'router-swap', [updCV()],
    (v) => isOk(v) && v.includes(`"amount":"u${Math.min(CHUNK, Number(bal0))}"`) && v.includes('"unsold":"u0"'));
  let rp = routerPrint(r.receipt);
  check('router v6-1 smart print present (zest-ok / zest-in fields)', rp.includes('(zest-ok ') && rp.includes('(zest-in '), rp.slice(0, 600));
  note(`A chunk: router print zest-ok ${/\(zest-ok true\)/.test(rp)}, zest-in ${field(rp, 'zest-in')}, zest-out ${field(rp, 'zest-out')} (live pool u3 holds dust only)`);
  await tx('same-burn-block second router-swap rejected (u16044)', STRANGER, V, 'router-swap', [updCV()], isErr(16044));
  await advance(1);
  await freshUpd(true);
  const left = BigInt((await evalS(V, '(sbtc-balance)')).slice(1));
  must('sBTC left for the split sales', left > 4n, `u${left}`);
  const q = left / 4n, q4 = left - 3n * q;
  const zArgs = (amt, jing, zest, ticks, dlmm) => [uintCV(amt), uintCV(jing), uintCV(zest), listCV(ticks.map((t) => intCV(t))), uintCV(dlmm), uintCV(0), uintCV(0), updCV()];
  const zdArgs = (amt, zest, ticks, dlmm) => [uintCV(amt), uintCV(zest), listCV(ticks.map((t) => intCV(t))), uintCV(dlmm), uintCV(0), uintCV(0)];
  setGroup('A zest entries: pool admin only');
  await tx('stranger router-swap-split-zest -> u16000', STRANGER, V, 'router-swap-split-zest', zArgs(q, 0, 0, [], q), isErr(16000));
  await tx('stranger router-swap-split-dia-zest -> u16000', STRANGER, V, 'router-swap-split-dia-zest', zdArgs(q, 0, [], q), isErr(16000));
  await ev('the pool contract itself (contract-caller = pool, not admin) -> u16000', PL, `(contract-call? '${V} router-swap-split-zest u${q} u0 u0 (list) u${q} u0 u0 ${hexUpd()})`, '(err u16000)');
  await ev('pool get-admin is DEP', PL, '(get-admin)', DEP);
  await tx('admin split-zest mismatch counts zest -> u16040', DEP, V, 'router-swap-split-zest', zArgs(q, 0, 1, [], q), isErr(16040));
  // v6-1: selling sBTC walks Zest ticks UPWARD; a descending list is a bad route,
  // caught by the router as a 0 fill, and with fallback none the planned min-out fails.
  await tx('admin split-zest, Zest slice > 0 with descending (wrong-way) ticks -> zest 0, router u3002', DEP, V, 'router-swap-split-zest', zArgs(q, 0, q / 2n, [-1, -2, -3], q - q / 2n), isErr(3002));
  await tx('admin split-dia-zest, same wrong-way ticks -> router u3002', DEP, V, 'router-swap-split-dia-zest', zdArgs(q, q / 2n, [-1, -2, -3], q - q / 2n), isErr(3002));
  await ev('the failed attempts left the balance untouched', V, '(sbtc-balance)', `u${left}`);
  let sr = await tx(`admin router-swap-split-zest u${q}: zest u0 + empty ticks, dlmm leg`, DEP, V, 'router-swap-split-zest', zArgs(q, 0, 0, [], q),
    (v) => isOk(v) && v.includes('"notification":"router-swap-split-zest"') && v.includes('"zest":"u0"') && v.includes('"unsold":"u0"'));
  rp = routerPrint(sr.receipt);
  check('router v6-1 swap print: zest-in u0', rp.includes('(zest-in u0)'), rp.slice(0, 500));
  await ev('split-zest sold exactly its amount', V, '(sbtc-balance)', `u${left - q}`);
  await tx('split shares the cooldown: same-block router-swap rejected', STRANGER, V, 'router-swap', [updCV()], isErr(16044));
  setGroup('A trait-v2 splits through the live pool wrappers');
  await advance(1);
  await freshUpd(true);
  await tx('stranger cannot use pool.router-swap-split', STRANGER, PL, 'router-swap-split', [uintCV(q), uintCV(0), uintCV(q), uintCV(0), uintCV(0), updCV(), P_(V)], (v) => !isOk(v));
  await tx(`admin pool.router-swap-split u${q} -> v3 (trait-v2 shape, no zest key)`, DEP, PL, 'router-swap-split', [uintCV(q), uintCV(0), uintCV(q), uintCV(0), uintCV(0), updCV(), P_(V)],
    (v) => isOk(v) && v.includes('"notification":"router-swap-split"') && !v.includes('"zest"') && v.includes('"unsold":"u0"'));
  await advance(1);
  await tx(`admin pool.router-swap-split-dia u${q} -> v3`, DEP, PL, 'router-swap-split-dia', [uintCV(q), uintCV(q), uintCV(0), uintCV(0), P_(V)],
    (v) => isOk(v) && v.includes('"notification":"router-swap-split-dia"') && !v.includes('"zest"') && v.includes('"unsold":"u0"'));
  await advance(1);
  await tx(`admin router-swap-split-dia-zest u${q4}: zest u0 + empty ticks`, DEP, V, 'router-swap-split-dia-zest', zdArgs(q4, 0, [], q4),
    (v) => isOk(v) && v.includes('"notification":"router-swap-split-dia-zest"') && v.includes('"zest":"u0"') && v.includes('"unsold":"u0"'));
  await ev('vault drained', V, '(is-empty)', 'true');
  await ev('clock ready to finish', V, '(get-clock)', (v) => v.includes('(batch-start none)') || v.includes('ready'));
  await tx('public pool.finalize-swap(v3): real finish attributes the STX', STRANGER, PL, 'finalize-swap', [P_(V)], (v) => /^\{"ok":"u[1-9]\d*"\}$/.test(v));
  await ev('tranche has a positive STX pot', PL, `(> (get-stx-pot u${cycle} u${trn}) u0)`, 'true');
  const s0 = await stxBal(STRANGER);
  await tx('pay-stx-stakers pays the single staker', STRANGER, PL, 'pay-stx-stakers', [listCV([P_(STRANGER)]), uintCV(cycle), uintCV(trn)], isOk);
  const s1 = await stxBal(STRANGER);
  check('staker received native STX', s1 > s0, `before ${s0}, after ${s1}`);
  await ev('vault STX back to the pyth-fee reserve (u0 at fee 0)', V, '(stx-get-balance current-contract)', 'u0');
  await ev('vault clock clear after finish', V, '(get-clock)', (v) => v.includes('(batch-start none)'));

  // ================= test copies (pre 9e03379 / fix c9dd550) =================
  setGroup('B-E deploy the driver + test copies');
  d = await deploy(TPOOL, tpoolSrc, ClarityVersion.Clarity4);
  must(`deploy fork-only driver ${TPOOL} (get-admin = DEP, fund-vault)`, d.ok, d.detail);
  const copies = { 'tv3-s-pre': preSrc, 'tv3-s-fix': vaultSrc, 'tv3-d-pre': preSrc, 'tv3-d-fix': vaultSrc, 'tv3-d50-fix': vaultSrc, 'tv3-r-fix': vaultSrc, 'tv3-z-fix': vaultSrc, 'tv3-zs-fix': vaultSrc };
  for (const [n, s] of Object.entries(copies)) { d = await deploy(n, testCopy(s), ClarityVersion.Clarity6); must(`deploy ${n} (${s === preSrc ? 'pre 9e03379' : 'fix c9dd550'}, POOL -> driver only)`, d.ok, d.detail); }
  const id = (n) => `${DEP}.${n}`;
  await ev('pre copy: slack u8, DUST_SATS u2', id('tv3-s-pre'), '(list ROUTER_SLACK_SATS DUST_SATS)', '(list u8 u2)');
  await ev('fix copy: slack u72', id('tv3-s-fix'), 'ROUTER_SLACK_SATS', 'u72');
  for (const n of Object.keys(copies)) await drv(`${n}: window-blocks u0 (driver)`, id(n), 'set-window-blocks u0', '(ok true)');

  // ---- B: slack on a small router-swap over the live dust-only Zest pool
  setGroup('B slack u8 vs u72: small router-swap, live Zest pool (dust bins)');
  await freshUpd(true);
  const SMALL = Number(process.env.SMALL_SATS || 5000);
  const bRes = {};
  for (const k of ['pre', 'fix']) {
    const n = `tv3-s-${k}`;
    await fundCopy(`B ${k}`, id(n), SMALL);
    const rr = await call(STRANGER, id(n), 'router-swap', [updCV()]);
    const v = rr.vm ? `ENGINE-ERR ${show(rr.vm)}` : cvString(rr);
    const p = routerPrint(rr.receipt);
    bRes[k] = { v, zestIn: field(p, 'zest-in'), zestOut: field(p, 'zest-out'), zestOk: /\(zest-ok true\)/.test(p) };
    console.log(`  B ${k}: ${v.slice(0, 300)} | zest-ok ${bRes[k].zestOk} in ${bRes[k].zestIn} out ${bRes[k].zestOut}`);
  }
  check(`B fix (u72): router-swap of ${SMALL} sats ok, sells it all`, isOk(bRes.fix.v) && bRes.fix.v.includes('"unsold":"u0"'), bRes.fix.v.slice(0, 300));
  note(`B pre (u8): ${bRes.pre.v.slice(0, 160)}; fix (u72): ${bRes.fix.v.slice(0, 160)}; Zest on the live pool: pre zest-ok ${bRes.pre.zestOk} in ${bRes.pre.zestIn} out ${bRes.pre.zestOut}, fix zest-ok ${bRes.fix.zestOk} in ${bRes.fix.zestIn} out ${bRes.fix.zestOut}`);

  // ---- C: #38 leftover
  setGroup('C #38: leftover after a chunk sale (pre: 3..8 window stuck; fix: <= 72 counts as empty)');
  await freshUpd(true);
  const runChunk = async (n, fundSats, label) => {
    await fundCopy(label, id(n), fundSats);
    await drv(`${label}: chunk cap 20000 (driver)`, id(n), 'set-max-chunk-sats u20000', '(ok true)');
    // the chunk sells through a DLMM-only split (no Zest walk), so the leftover is exact
    return drv(`${label}: driver router-swap-split 20000 on DLMM`, id(n), `router-swap-split u20000 u0 u20000 u0 u0 ${hexUpd()}`, (v) => evOk(v) && v.includes('(unsold u0)'));
  };
  await runChunk('tv3-d-pre', 20005, 'C pre (5 left)');
  await runChunk('tv3-d-fix', 20005, 'C fix (5 left)');
  await runChunk('tv3-d50-fix', 20050, 'C fix (50 left)');
  await advance(1);
  await freshUpd(true);
  for (const [n, left5, fx] of [['tv3-d-pre', 5n, false], ['tv3-d-fix', 5n, true], ['tv3-d50-fix', 50n, true]]) {
    const lbl = `C ${fx ? 'fix' : 'pre'} (${left5} left)`;
    await ev(`${lbl}: leftover is ${left5} sats`, id(n), '(sbtc-balance)', `u${left5}`);
    await ev(`${lbl}: batch ${fx ? 'already closed by the chunk sale (ready-to-finish)' : 'still open'}`, id(n), '(get-clock)',
      (v) => (fx ? v.includes('(batch-start none)') && v.includes('(ready-to-finish true)') : v.includes('(batch-start (some') && v.includes('(ready-to-finish false)')));
    await tx(`${lbl}: router-swap on the leftover -> ${fx ? 'u16031 (no open batch)' : 'u16047 (sold must exceed slack u8)'}`, STRANGER, id(n), 'router-swap', [updCV()], isErr(fx ? 16031 : 16047));
    await ev(`${lbl}: is-empty ${fx}`, id(n), '(is-empty)', String(fx));
    await tx(`${lbl}: close-batch -> ${fx ? 'u16032 (already closed)' : 'u16043 (not empty)'}`, STRANGER, id(n), 'close-batch', [], isErr(fx ? 16032 : 16043));
    await drv(`${lbl}: finish (driver) -> ${fx ? 'ok, pays out' : 'u16032 (not ready)'}`, id(n), 'finish', (v) => (fx ? /^\(ok u[1-9]\d*\)$/.test(v) : v === '(err u16032)'));
    await ev(`${lbl}: batch clock ${fx ? 'cleared' : 'still set'}`, id(n), '(get-clock)', (v) => (fx ? v.includes('(batch-start none)') && v.includes('(ready-to-finish false)') : v.includes('(batch-start (some')));
  }

  // ---- D: router-swap with a Jing partial, refund just over min-x, under 2 x min-x
  setGroup('D router-swap allowance 2 x min-x: Jing partial with refund > min-x');
  await freshUpd(true);
  const mid = S.MID;
  await tx(`FIXTURE: whale STX bid ${BID} uSTX at mid + 5% (fork only)`, STX_WHALE, MK, 'deposit-token-y', [uintCV(BID), uintCV(mid * 105n / 100n), noneCV(), P_(WSTX), stringAsciiCV('wstx')], isOk);
  await freshUpd(true);
  await tx('keeper settles the bid', DEP, MK, 'settle-token-y-deposit', [P_(STX_WHALE), updCV(), P_(WSTX), stringAsciiCV('wstx')], () => true);
  const capS = await evalS(MK, `(let ((m (unwrap-panic (refresh-mid ${hexUpd()})))) { mid: m, cap: (get-taker-capacity m (/ (* m u9900) u10000) true '${id('tv3-r-fix')} none) })`);
  console.log(`  capacity: ${capS.slice(0, 400)}`);
  const capNet = (() => { const m = capS.match(/\(net-cap u(\d+)\)/); return m ? BigInt(m[1]) : null; })();
  must('taker capacity read after the bid', capNet !== null && capNet > 2000n, capS.slice(0, 400));
  const minX = BigInt((await evalS(MK, '(get min-token-x (get-min-deposits))')).slice(1));
  const net = capNet + minX - 1n, gross = ((net + 1n) * 10020n - 1n) / 10000n;
  note(`D: capacity ${capNet} net sats, min-x ${minX}; vault sells gross ${gross} (net ${net}) so the market refunds min-x - 1 + rebate`);
  await fundCopy('D fix', id('tv3-r-fix'), Number(gross));
  await freshUpd(true);
  const dr = await tx(`D fix: permissionless router-swap ${gross} (Jing first) -> ok under amount + 2 x min-x`, STRANGER, id('tv3-r-fix'), 'router-swap', [updCV()], (v) => isOk(v));
  const dp = routerPrint(dr.receipt);
  console.log(`  D router print: ${dp.slice(0, 900)}`);
  // the smart path sizes the Jing leg at the market's cap (jing-in < amount) and sells
  // the rest on the next venues: the vault's outflow is exactly amount, no refund
  // to re-sell; the 2 x min-x headroom only has to cover rebate rounding here
  const outflow = (dr.receipt?.events ?? []).map((x) => typeof x === 'string' ? JSON.parse(x) : x)
    .filter((e) => e.ft_transfer_event && e.ft_transfer_event.sender === id('tv3-r-fix')).reduce((a, e) => a + BigInt(e.ft_transfer_event.amount), 0n);
  const jin = field(dp, 'jing-in') ?? 0n, dRest = gross - jin;
  note(`D: jing-in ${jin} of ${gross} (Jing partial), rest ${dRest} sold on DLMM/Zest, vault sBTC outflow ${outflow}`);
  check('D: Jing filled in part (0 < jing-in < amount) and the rest (> min-x) was sold in the same call', jin > 0n && jin < gross && dRest > minX && (field(dp, 'unsold') ?? 1n) === 0n, `jing-in ${jin} rest ${dRest}`);
  check('D: vault sBTC outflow = amount (smart path: no market refund to re-sell), inside amount + 2 x min-x', outflow === gross, `${outflow} vs ${gross}`);
  await ev('D fix: vault left with at most the slack', id('tv3-r-fix'), '(sbtc-balance)', (v) => /^u\d+$/.test(v) && BigInt(v.slice(1)) <= 72n);

  // ---- E: Zest fills on pool u3 (LP band, fork only)
  setGroup('E Zest fills on pool u3 (fork-only LP band of STX bins above tick(mid))');
  await freshUpd(true);
  const INV = 10n ** 28n;
  const midwad = INV / S.MID;
  const tm = Number(await evalS(ROUTER, `(zest-tick u${midwad})`));
  note(`E: mid ${S.MID}, mid-wad ${midwad}, router tick(mid) ${tm}`);
  const NB = 10, STX_PER_BIN = 3_000_000_000n;
  await stxTransfer(WHALE.y, LP, STX_PER_BIN * BigInt(NB) + 10_000_000n);
  const upT = Array.from({ length: NB }, (_, i) => tm + 1 + i);
  const pos = (t) => tupleCV({ tick: intCV(t), 'max-x': uintCV(0), 'max-y': uintCV(STX_PER_BIN), 'min-price': uintCV(0), 'max-price': uintCV(UMAX), 'min-shares': uintCV(1) });
  await tx(`FIXTURE: LP add-to-position tick ${upT[0]}: 3000 STX (y)`, LP, ZPOOL, 'add-to-position',
    [P_(SBTC), P_(ZWSTX), uintCV(3), intCV(upT[0]), uintCV(0), uintCV(STX_PER_BIN), uintCV(0), uintCV(UMAX), uintCV(1)], isOk);
  await tx(`FIXTURE: LP add-to-positions-many ticks ${upT[1]}..${upT[NB - 1]}: 3000 STX each`, LP, ZROUTER, 'add-to-positions-many',
    [P_(SBTC), P_(ZWSTX), uintCV(3), listCV(upT.slice(1).map(pos))], isOk);
  const ZS = 50_000n, DL = 50_000n;
  for (const n of ['tv3-z-fix', 'tv3-zs-fix']) await fundCopy(`E ${n}`, id(n), Number(ZS + DL));
  await drv('E z-fix: slippage-bps u300 (driver; bin tm+1 is up to 1% + 0.3% fee off the mid)', id('tv3-z-fix'), 'set-slippage-bps u300', '(ok true)');
  await freshUpd(true);
  const zt = upT.slice(0, 10);
  const er = await tx(`E admin router-swap-split-zest ${ZS + DL}: zest ${ZS} on ticks ${zt[0]}..${zt[zt.length - 1]} + dlmm ${DL}`, DEP, id('tv3-z-fix'), 'router-swap-split-zest',
    [uintCV(ZS + DL), uintCV(0), uintCV(ZS), listCV(zt.map((t) => intCV(t))), uintCV(DL), uintCV(0), uintCV(0), updCV()], (v) => isOk(v) && v.includes('"unsold":"u0"'));
  const ep = routerPrint(er.receipt);
  console.log(`  E split router print: ${ep.slice(0, 900)}`);
  check('E split-zest: Zest filled on pool u3 (zest-in > 0, zest-out > 0)', (field(ep, 'zest-in') ?? 0n) > 0n && (field(ep, 'zest-out') ?? 0n) > 0n, `in ${field(ep, 'zest-in')} out ${field(ep, 'zest-out')}`);
  const lim = (S.MID * (10000n - 300n)) / 10000n;
  const zin = field(ep, 'zest-in') ?? 0n, zout = field(ep, 'zest-out') ?? 0n;
  check('E split-zest: Zest leg at or above the vault floor (out >= in x limit, slack 2)', zin > 0n && zout + 2n >= ((zin) * lim) / 10_000_000_000n, `in ${zin} out ${zout} limit ${lim}`);
  await advance(1);
  await freshUpd(true);
  // DIA path on the second copy (default no-pyth slippage 10%)
  const dz = await tx(`E admin router-swap-split-dia-zest ${ZS + DL}: zest ${ZS} + dlmm ${DL} (DIA price)`, DEP, id('tv3-zs-fix'), 'router-swap-split-dia-zest',
    [uintCV(ZS + DL), uintCV(ZS), listCV(zt.map((t) => intCV(t))), uintCV(DL), uintCV(0), uintCV(0)], (v) => isOk(v) && v.includes('"unsold":"u0"'));
  const dzp = routerPrint(dz.receipt);
  console.log(`  E dia router print: ${dzp.slice(0, 900)}`);
  check('E split-dia-zest: Zest filled on pool u3 (zest-in > 0, zest-out > 0)', (field(dzp, 'zest-in') ?? 0n) > 0n && (field(dzp, 'zest-out') ?? 0n) > 0n, `in ${field(dzp, 'zest-in')} out ${field(dzp, 'zest-out')}`);
  // smart router-swap on a third balance: fund the B fix copy again (its batch closed)
  await advance(1);
  await freshUpd(true);
  await drv('E smart: finish the B batch first (driver)', id('tv3-s-fix'), 'finish', (v) => v.startsWith('(ok'));
  await fundCopy('E smart', id('tv3-s-fix'), 20000);
  const sm = await tx('E permissionless router-swap 20000 on the seeded pool (smart: Jing -> Zest -> DLMM)', STRANGER, id('tv3-s-fix'), 'router-swap', [updCV()], (v) => isOk(v) && v.includes('"unsold":"u0"'));
  const smp = routerPrint(sm.receipt);
  note(`E smart: zest-ok ${/\(zest-ok true\)/.test(smp)}, zest-in ${field(smp, 'zest-in')}, zest-out ${field(smp, 'zest-out')}`);
} catch (e) {
  if (!(e instanceof C.Stop)) { console.error(e); S.fails.push(`EXCEPTION ${e.message}`); } else console.log(e.message);
}

C.summary();
const dir = resolve(here, 'results/pool-vault-stx'); mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, 'autoswap-v3.json'), JSON.stringify({ urls, hashes, passed: S.passed, total: S.checks, fails: S.fails, notes: S.notes, groups: S.groups }, null, 2) + '\n');
process.exit(S.fails.length ? 1 : 0);
