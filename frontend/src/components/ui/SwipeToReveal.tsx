import { ReactNode, useRef, useState } from 'react';

interface SwipeAction {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  className: string;
}

const ACTION_WIDTH = 64;

/**
 * Wraps a row/card so it reveals action buttons on a left swipe (touch only).
 * Mouse/pointer input is left alone so desktop keeps its existing hover affordance.
 */
export default function SwipeToReveal({
  children, actions, className = '',
}: { children: ReactNode; actions: SwipeAction[]; className?: string }) {
  const [offset, setOffset] = useState(0);
  const dragging = useRef(false);
  // 'none' until the finger has moved enough to tell a sideways swipe from a scroll.
  const axis = useRef<'none' | 'x' | 'y'>('none');
  const moved = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const startOffset = useRef(0);
  const maxOffset = actions.length * ACTION_WIDTH;

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    dragging.current = true;
    axis.current = 'none';
    moved.current = false;
    start.current = { x: e.clientX, y: e.clientY };
    startOffset.current = offset;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const dx = e.clientX - start.current.x, dy = e.clientY - start.current.y;
    if (axis.current === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return; // still a tap
      axis.current = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (axis.current === 'x') e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (axis.current !== 'x') return; // vertical: let the page scroll
    moved.current = true;
    setOffset(Math.max(-maxOffset, Math.min(0, startOffset.current + dx)));
  };

  const endDrag = () => {
    if (!dragging.current) return;
    dragging.current = false;
    if (axis.current === 'x') setOffset((o) => (o < -maxOffset / 2 ? -maxOffset : 0));
    axis.current = 'none';
  };

  // A swipe must not also count as a tap on the row (which would open the editor).
  const onClickCapture = (e: React.MouseEvent) => {
    if (moved.current) { e.stopPropagation(); e.preventDefault(); moved.current = false; return; }
    if (offset !== 0) { e.stopPropagation(); setOffset(0); } // tap on an open row just closes it
  };

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {/* Hidden until a swipe starts, so no sliver of the buttons shows at the row's edge. */}
      <div className="absolute inset-y-0 right-0 flex" style={{ width: maxOffset, visibility: offset === 0 ? 'hidden' : 'visible' }}>
        {actions.map((a, i) => (
          <button
            key={i}
            onClick={() => { a.onClick(); setOffset(0); }}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${a.className}`}
          >
            {a.icon}
            {a.label}
          </button>
        ))}
      </div>
      <div
        className="relative h-full bg-surface"
        style={{
          transform: `translateX(${offset}px)`,
          transition: dragging.current ? 'none' : 'transform 200ms ease-out',
          touchAction: 'pan-y',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={onClickCapture}
      >
        {children}
      </div>
    </div>
  );
}
