import { Maximize2, Minus, Plus } from 'lucide-react';
import { useCallback, useRef } from 'react';

export const MIN_BOARD_SIZE = 340;
export const MAX_BOARD_SIZE = 820;
export const DEFAULT_BOARD_SIZE = 540;

export function clampBoardSize(size: number): number {
  return Math.max(MIN_BOARD_SIZE, Math.min(MAX_BOARD_SIZE, Math.round(size)));
}

interface BoardSizeControlsProps {
  sizePx: number;
  onChangeSize: (nextSize: number) => void;
}

export function BoardSizeControls({ sizePx, onChangeSize }: BoardSizeControlsProps) {
  const pct = Math.round((sizePx / DEFAULT_BOARD_SIZE) * 100);

  return (
    <div
      className="hidden items-center gap-1 rounded-xl border border-slate-800 bg-[#151921] p-1 sm:inline-flex"
      title="Ajustar tamaño del tablero (o arrastra la esquina inferior derecha del tablero)"
    >
      <button
        type="button"
        onClick={() => onChangeSize(clampBoardSize(sizePx - 40))}
        disabled={sizePx <= MIN_BOARD_SIZE}
        title="Reducir tablero"
        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => onChangeSize(DEFAULT_BOARD_SIZE)}
        title="Restablecer tamaño por defecto"
        className="min-w-[44px] rounded-lg px-1.5 py-1 text-center font-mono-chess text-[11px] font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
      >
        {pct}%
      </button>
      <button
        type="button"
        onClick={() => onChangeSize(clampBoardSize(sizePx + 40))}
        disabled={sizePx >= MAX_BOARD_SIZE}
        title="Agrandar tablero"
        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-35"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

interface BoardResizeGripProps {
  sizePx: number;
  onChangeSize: (nextSize: number) => void;
}

/**
 * Chessable-style bottom-right corner drag handle to resize the board smoothly with the mouse.
 */
export function BoardResizeGrip({ sizePx, onChangeSize }: BoardResizeGripProps) {
  const dragStateRef = useRef<{ startX: number; startY: number; startSize: number } | null>(null);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      dragStateRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startSize: sizePx,
      };

      const onPointerMove = (moveEvent: PointerEvent) => {
        const state = dragStateRef.current;
        if (!state) return;
        const deltaX = moveEvent.clientX - state.startX;
        const deltaY = moveEvent.clientY - state.startY;
        // Diagonal drag average gives natural Chessable-like resize feel
        const delta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY;
        onChangeSize(clampBoardSize(state.startSize + delta));
      };

      const onPointerUp = () => {
        dragStateRef.current = null;
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [onChangeSize, sizePx]
  );

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      title="Arrastra para agrandar o reducir el tablero"
      aria-label="Redimensionar tablero"
      className="group absolute -right-1.5 -bottom-1.5 z-20 hidden h-7 w-7 cursor-nwse-resize items-center justify-center rounded-lg border border-slate-600/90 bg-[#151921]/95 text-slate-300 shadow-lg transition-all hover:scale-110 hover:border-emerald-400 hover:bg-emerald-500 hover:text-slate-950 sm:flex"
    >
      <Maximize2 className="h-3.5 w-3.5 rotate-90" />
    </button>
  );
}
