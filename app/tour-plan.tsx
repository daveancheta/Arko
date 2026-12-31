import type { CSSProperties } from "react";
import styles from "./landing.module.css";

export const rooms = [
  {
    name: "Living room",
    src: "/room0.webp",
    alt: "A low linen sofa and oak coffee table beside glass doors facing a sunlit olive tree.",
    note: "The glass doors slide back along the length of the sofa, opening the living room onto the terrace.",
    x: 119,
    y: 210,
    angle: -38,
    bounds: [0, 108, 162, 154],
    links: [
      { room: 1, x: 40, y: 46 },
      { room: 2, x: 79, y: 55 },
    ],
  },
  {
    name: "Kitchen",
    src: "/room1.webp",
    alt: "An oak kitchen with a stone island looking across the terrace to the courtyard.",
    note: "The sink sits at the far end of the stone island, directly opposite the olive tree.",
    x: 116,
    y: 67,
    angle: 42,
    bounds: [0, 0, 360, 108],
    links: [
      { room: 0, x: 34, y: 48 },
      { room: 2, x: 75, y: 52 },
    ],
  },
  {
    name: "Courtyard",
    src: "/room2.webp",
    alt: "The view from under the olive tree through two walls of glass into the house.",
    note: "From beneath the branches you can see the living room and the kitchen at once.",
    x: 276,
    y: 150,
    angle: 196,
    bounds: [162, 108, 198, 154],
    links: [
      { room: 0, x: 34, y: 53 },
      { room: 1, x: 64, y: 45 },
    ],
  },
];

type PlanProps = {
  view: number;
  choose: (index: number) => void;
  expanded?: boolean;
};

export function TourPlan({ view, choose, expanded = false }: PlanProps) {
  const current = rooms[view];
  const gradient = expanded ? "map-field" : "tour-field";
  return (
    <div className={styles.plan} data-expanded={expanded} role="group" aria-label="Ground floor">
      <svg viewBox="0 0 360 262" fill="none" stroke="currentColor" aria-hidden="true">
        <defs>
          <linearGradient id={gradient} stopColor="var(--beam)">
            <stop stopColor="var(--beam)" stopOpacity=".7" />
            <stop offset="1" stopColor="var(--beam)" stopOpacity=".08" />
          </linearGradient>
        </defs>
        <path d="M4 4h352v254H4Z" fill="var(--floor)" stroke="none" />
        <g strokeWidth="1.3" opacity=".76">
          {/* Cabinets, island and stools */}
          <path d="M5 31h23V5m0 22h219V5M28 5v22m44 0V5m53 0v22m43 0V5m42 0v22M5 31v54h23V31M5 59h23" />
          <rect x="149" y="49" width="92" height="27" rx="2" />
          <rect x="159" y="54" width="18" height="12" rx="2" />
          <path d="M168 53v7" />
          {[185, 207, 229].map((x) => (
            <circle key={x} cx={x} cy="87" r="6" />
          ))}
          {/* Dining table and chairs */}
          <rect x="269" y="32" width="60" height="46" rx="5" />
          <path d="M276 32v-6q0-4 4-4h9q4 0 4 4v6m10 0v-6q0-4 4-4h9q4 0 4 4v6M276 78v6q0 4 4 4h9q4 0 4-4v-6m10 0v6q0 4 4 4h9q4 0 4-4v-6M269 46h-6q-4 0-4 4v10q0 4 4 4h6m60-18h6q4 0 4 4v10q0 4-4 4h-6" />
          {/* Sofa, rug, coffee table and reading chair */}
          <rect x="24" y="134" width="106" height="96" rx="1" />
          <path d="M14 139h35v70h40v34H14Zm8 0v96h67M22 174h27m0 35v26m20-26v26" />
          <rect x="63" y="149" width="31" height="48" rx="3" />
          <rect x="108" y="125" width="30" height="30" rx="6" transform="rotate(30 123 140)" />
          <circle cx="31" cy="118" r="10" />
          {/* The sliding door tracks and paving continue around the courtyard. */}
          <path d="M162 121v122m-5-122v62h10v60m9-135h165m-165-5h82v10h83" />
          <path strokeDasharray="5 4" d="M356 108v150H162" />
          <path
            opacity=".38"
            d="M204 111v147m38-147v147m38-147v147m38-147v147M166 145h190m-190 37h190m-190 37h190"
          />
          <g transform="translate(244 195)">
            <path d="M0 0-30-19l17 3-10-24 16 20L-1-44 7-20 26-32 19-6 43-9 20 4 42 24 14 16 17 39 0 20-16 42-19 17-38 22-23 5-42-6Z" />
            <path d="M-18-12-7-5-8-22 0-9 12-24 8-5 31 0 12 6 19 16 0 10-10 28-11 10-28 7-14 0Z" />
            <circle r="43" strokeDasharray="2 3" />
            <circle r="4" fill="currentColor" />
          </g>
        </g>
        <path d="M162 244v14H4V4h352v104h-16m-164 0h-14v14" strokeWidth="5" />
        <path
          d="M0 0 87 -57 A104 104 0 0 1 87 57Z"
          transform={`translate(${current.x} ${current.y}) rotate(${current.angle})`}
          stroke="none"
          fill={`url(#${gradient})`}
        />
      </svg>
      {rooms.map(({ name, x, y, bounds: [left, top, width, height] }, i) => (
        <button
          key={name}
          type="button"
          style={
            {
              left: (left / 360) * 100 + "%",
              top: (top / 262) * 100 + "%",
              width: (width / 360) * 100 + "%",
              height: (height / 262) * 100 + "%",
              "--x": ((x - left) / width) * 100 + "%",
              "--y": ((y - top) / height) * 100 + "%",
            } as CSSProperties
          }
          aria-pressed={view === i}
          aria-label={name}
          onClick={() => choose(i)}
        >
          <span>{name}</span>
        </button>
      ))}
    </div>
  );
}
