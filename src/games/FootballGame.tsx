import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Trophy } from 'lucide-react';
import { MultiplayerRoomBar } from '../components/MultiplayerRoomBar.tsx';
import { usePlatform } from '../context/PlatformContext.tsx';
import { prepareCanvas2d } from '../lib/frameLoop.ts';
import { soundFx } from '../lib/sound.ts';
import type { SignedReceipt } from '../shared/types.ts';

const FW = 520;
const FH = 310;

const ZONES = [
  { id: 0, label: 'Top Left', tx: 140, ty: 78 },
  { id: 1, label: 'Top Center', tx: 260, ty: 76 },
  { id: 2, label: 'Top Right', tx: 380, ty: 78 },
  { id: 3, label: 'Low Left', tx: 140, ty: 146 },
  { id: 4, label: 'Low Center', tx: 260, ty: 148 },
  { id: 5, label: 'Low Right', tx: 380, ty: 146 },
];

interface ShotFlight {
  active: boolean;
  startTime: number;
  durationMs: number;
  playerZone: number;
  keeperZone: number;
  goal: boolean;
}

export function FootballGame({ entryFee }: { entryFee: number }) {
  const { user, activeRoom, apiFetch, applyServerReceipt } = usePlatform();
  const isOnline = Boolean(activeRoom && activeRoom.gameId === 'football');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const flightRef = useRef<ShotFlight>({
    active: false,
    startTime: 0,
    durationMs: 420,
    playerZone: 1,
    keeperZone: 4,
    goal: true,
  });

  const [round, setRound] = useState(1);
  const [myScore, setMyScore] = useState(0);
  const [botScore, setBotScore] = useState(0);
  const [shooting, setShooting] = useState(false);
  const [hoverZone, setHoverZone] = useState<number | null>(null);
  const [lastShot, setLastShot] = useState<{ playerZone: number; keeperZone: number; goal: boolean } | null>(null);
  const [botShotText, setBotShotText] = useState('Click any corner of the goal or press keys 1–6 to shoot.');
  const [finished, setFinished] = useState(false);

  const hoverRef = useRef<number | null>(null);
  hoverRef.current = hoverZone;

  const resetMatch = () => {
    flightRef.current.active = false;
    setRound(1);
    setMyScore(0);
    setBotScore(0);
    setShooting(false);
    setLastShot(null);
    setBotShotText('5-Kick Shootout ready. Pick a target zone!');
    setFinished(false);
  };

  // Continuous 120Hz+ Canvas Pitch + Curved Shot Trajectory + Diving Keeper Loop
  useEffect(() => {
    let raf = 0;

    const draw = (now: number) => {
      const ctx = prepareCanvas2d(canvasRef.current, FW, FH, true);
      if (ctx) {
        // Sky & Stadium backdrop
        const sky = ctx.createLinearGradient(0, 0, 0, FH);
        sky.addColorStop(0, '#041a10');
        sky.addColorStop(0.56, '#062e1e');
        sky.addColorStop(0.57, '#065f46');
        sky.addColorStop(1, '#043927');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, FW, FH);

        // Penalty turf perspective stripes
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(45, 176);
        ctx.lineTo(FW - 45, 176);
        ctx.moveTo(75, 250);
        ctx.lineTo(445, 250);
        ctx.moveTo(75, 250);
        ctx.lineTo(100, 176);
        ctx.moveTo(445, 250);
        ctx.lineTo(420, 176);
        ctx.stroke();

        // Goal Frame + Net
        const gx = 90;
        const gy = 48;
        const gw = 340;
        const gh = 128;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.fillRect(gx, gy, gw, gh);

        ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
        ctx.lineWidth = 1;
        for (let x = gx + 17; x < gx + gw; x += 17) {
          ctx.beginPath();
          ctx.moveTo(x, gy);
          ctx.lineTo(x, gy + gh);
          ctx.stroke();
        }
        for (let y = gy + 16; y < gy + gh; y += 16) {
          ctx.beginPath();
          ctx.moveTo(gx, y);
          ctx.lineTo(gx + gw, y);
          ctx.stroke();
        }

        // Hover zone highlight
        if (hoverRef.current !== null && !flightRef.current.active) {
          const hz = ZONES[hoverRef.current];
          ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
          ctx.strokeStyle = '#34d399';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(hz.tx, hz.ty, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Goal Posts
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(gx, gy + gh);
        ctx.lineTo(gx, gy);
        ctx.lineTo(gx + gw, gy);
        ctx.lineTo(gx + gw, gy + gh);
        ctx.stroke();

        const fl = flightRef.current;
        const tRaw = fl.active ? Math.min(1, (now - fl.startTime) / fl.durationMs) : 0;
        const t = 1 - Math.pow(1 - tRaw, 3);

        // Keeper Position (dives smoothly at 120fps)
        const kz = ZONES[fl.keeperZone];
        const kx = fl.active ? 260 + (kz.tx - 260) * Math.min(1, t * 1.15) : 260;
        const ky = fl.active ? 132 + (kz.ty - 132) * Math.min(1, t * 1.15) : 132;
        const diveTilt = fl.active ? ((kz.tx - 260) / 140) * 0.65 * Math.min(1, t * 1.2) : 0;

        ctx.save();
        ctx.translate(kx, ky);
        ctx.rotate(diveTilt);
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.roundRect(-14, -22, 28, 38, 8);
        ctx.fill();
        ctx.fillStyle = '#fde68a';
        ctx.beginPath();
        ctx.arc(0, -30, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#10b981';
        ctx.beginPath();
        ctx.arc(-18, -10, 6, 0, Math.PI * 2);
        ctx.arc(18, -10, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Ball Position along curved parabolic shot trajectory
        const startX = 260;
        const startY = 270;
        const target = ZONES[fl.playerZone];
        let bx = startX;
        let by = startY;
        let bRadius = 12;

        if (fl.active) {
          const ctrlX = (startX + target.tx) / 2 + (target.tx > 260 ? -24 : target.tx < 260 ? 24 : 0);
          const ctrlY = Math.min(startY, target.ty) - 55;
          const u = 1 - t;
          bx = u * u * startX + 2 * u * t * ctrlX + t * t * target.tx;
          by = u * u * startY + 2 * u * t * ctrlY + t * t * target.ty;
          bRadius = 12 - t * 4.5;

          if (!fl.goal && t > 0.72) {
            const bounce = (t - 0.72) / 0.28;
            bx += (target.tx < 260 ? -36 : 36) * bounce;
            by += 44 * bounce;
          }

          // Ball ground shadow
          ctx.fillStyle = 'rgba(0,0,0,0.32)';
          ctx.beginPath();
          ctx.ellipse(bx, Math.min(276, by + 26 * (1 - t) + 10), bRadius * 0.9, bRadius * 0.45, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.ellipse(startX, startY + 10, 11, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Spinning soccer ball
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(t * Math.PI * 4);
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(0, 0, bRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(0, 0, bRadius * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const shootAt = (zoneId: number) => {
    if (finished || shooting) return;
    const keeperZone = Math.floor(Math.random() * 6);
    const goal = zoneId !== keeperZone;

    setShooting(true);
    flightRef.current = {
      active: true,
      startTime: performance.now(),
      durationMs: 420,
      playerZone: zoneId,
      keeperZone,
      goal,
    };

    setTimeout(() => {
      const nextMy = myScore + (goal ? 1 : 0);
      const botGoal = Math.random() < 0.62;
      const nextBot = botScore + (botGoal ? 1 : 0);

      if (goal) soundFx.playGoal();
      else soundFx.playLose();

      setLastShot({ playerZone: zoneId, keeperZone, goal });
      setMyScore(nextMy);
      setBotScore(nextBot);
      setBotShotText(
        `${goal ? 'GOAL!' : 'SAVED!'} Keeper dived ${ZONES[keeperZone].label}. Opponent ${botGoal ? 'scored' : 'missed'}.`
      );
      setShooting(false);

      if (round >= 5) {
        setFinished(true);
        const won = nextMy >= nextBot;
        if (user) {
          void apiFetch<{ receipt: SignedReceipt }>('/api/match/settle', {
            method: 'POST',
            body: JSON.stringify({
              gameId: 'football',
              won,
              entryFee: isOnline ? entryFee : 0,
              summary: `Penalty Shootout ${nextMy} - ${nextBot}`,
            }),
          })
            .then((res) => applyServerReceipt(res.receipt, isOnline ? 'multiplayer' : 'practice', activeRoom?.roomCode || 'PRACTICE'))
            .catch(() => {});
        }
      } else {
        setRound((r) => r + 1);
      }
    }, 430);
  };

  const shootAtRef = useRef(shootAt);
  shootAtRef.current = shootAt;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= 6) {
        shootAtRef.current(n - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div>
      <MultiplayerRoomBar gameId="football" entryFee={entryFee} onPracticeStart={resetMatch} />

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-4 rounded-xl border border-emerald-900/60 bg-[#061810] p-4">
          <canvas
            ref={canvasRef}
            width={FW}
            height={FH}
            className="mx-auto aspect-[520/310] w-full max-w-[560px] rounded-xl border border-emerald-800/60"
          />

          <div className="grid grid-cols-3 gap-2.5">
            {ZONES.map((z, idx) => {
              const wasShot = lastShot?.playerZone === z.id;
              const wasKeeper = lastShot?.keeperZone === z.id;
              return (
                <button
                  key={z.id}
                  type="button"
                  disabled={finished || shooting}
                  onMouseEnter={() => setHoverZone(z.id)}
                  onMouseLeave={() => setHoverZone(null)}
                  onClick={() => shootAt(z.id)}
                  className={`gpu-smooth flex h-14 flex-col items-center justify-center rounded-lg border text-xs font-semibold transition-all duration-150 active:scale-95 disabled:opacity-60 ${
                    wasShot && lastShot?.goal
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : wasKeeper
                        ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                        : 'border-emerald-800/60 bg-[#06150e] text-slate-200 hover:-translate-y-0.5 hover:border-emerald-400 hover:bg-emerald-500/20'
                  }`}
                >
                  <span>
                    {idx + 1}. {z.label}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-center text-sm text-slate-300">{botShotText}</p>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-900/60 bg-[#091c13] p-5">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-white">Penalty Shootout</h3>
              <span className="font-mono text-xs text-emerald-400">Kick {Math.min(round, 5)}/5</span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-emerald-900/60 bg-[#06150e] p-3 text-center">
                <p className="text-xs text-slate-400">Your Goals</p>
                <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-emerald-400">{myScore}</p>
              </div>
              <div className="rounded-lg border border-emerald-900/60 bg-[#06150e] p-3 text-center">
                <p className="text-xs text-slate-400">Opponent</p>
                <p className="mt-1 font-mono text-3xl font-bold tabular-nums text-amber-300">{botScore}</p>
              </div>
            </div>

            {finished && (
              <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-center">
                <Trophy className="mx-auto h-6 w-6 text-amber-400" />
                <p className="mt-1 font-display text-base font-bold text-amber-200">
                  {myScore >= botScore ? 'Shootout Victory!' : 'Opponent Took the Shootout'}
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={resetMatch}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" /> New Shootout
          </button>
        </div>
      </div>
    </div>
  );
}
