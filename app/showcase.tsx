"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Expand,
  FilePenLine,
  Minimize,
  Scan,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { rooms, TourPlan } from "./tour-plan";
import { studies } from "./house-studies";
import { Dialog, Gallery, Guide, Brief, StudioLink, type Panel } from "./tour-panels";
import styles from "./landing.module.css";
export function HouseTour({ fontClass }: { fontClass: string }) {
  const [view, setView] = useState(0);
  const [study, setStudy] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [immersive, setImmersive] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLElement>(null);
  const current = rooms[view];
  const project = studies[study];
  const close = () => setPanel(null);
  const openBrief = (index: number) => {
    setStudy(index);
    setPanel("Design brief");
  };
  const move = useCallback((direction: number) => {
    setView((i) => (i + direction + rooms.length) % rooms.length);
  }, []);

  useEffect(() => {
    const canvas = scene.current!;
    let start: { x: number; y: number } | undefined;
    function begin(event: TouchEvent) {
      const point = event.touches[0];
      start = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : undefined;
    }
    function drag(event: TouchEvent) {
      if (!start) return;
      const { clientX, clientY } = event.touches[0];
      // Own a horizontal swipe before browser momentum can swallow the next tap.
      if (event.cancelable && Math.abs(clientX - start.x) > Math.abs(clientY - start.y)) {
        event.preventDefault();
      }
    }
    function end(event: TouchEvent) {
      if (!start) return;
      const dx = event.changedTouches[0].clientX - start.x;
      const dy = event.changedTouches[0].clientY - start.y;
      start = undefined;
      if (Math.abs(dx) > Math.max(55, Math.abs(dy) * 2)) {
        move(dx < 0 ? 1 : -1);
      }
    }
    canvas.addEventListener("touchstart", begin, { passive: true });
    canvas.addEventListener("touchmove", drag, { passive: false });
    canvas.addEventListener("touchend", end);
    return () => {
      canvas.removeEventListener("touchstart", begin);
      canvas.removeEventListener("touchmove", drag);
      canvas.removeEventListener("touchend", end);
    };
  }, [move]);

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (panel || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "Escape") setImmersive(false);
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        move(event.key === "ArrowLeft" ? -1 : 1);
      }
    }
    function fullscreen() {
      setImmersive(document.fullscreenElement === stage.current);
    }
    document.addEventListener("keydown", key);
    document.addEventListener("fullscreenchange", fullscreen);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("fullscreenchange", fullscreen);
    };
  }, [panel, move]);

  function toggleFullscreen() {
    if (immersive) {
      setImmersive(false);
      if (document.fullscreenElement === stage.current) void document.exitFullscreen();
    } else {
      setImmersive(true);
      // Keep a distraction-free view on browsers without native full screen.
      void stage.current?.requestFullscreen?.().catch(() => {});
    }
  }

  return (
    <div className={`${fontClass} ${styles.tour}`} ref={stage} data-immersive={immersive}>
      <header className={styles.masthead}>
        <Link className={styles.brand} href="/" aria-label="Arko home" onClick={() => setView(0)}>
          <Image src="/arko.svg" alt="" width={36} height={36} />
          Arko
        </Link>
        <span className={styles.brandNote}>3D home design</span>
        <nav aria-label="Main">
          <button onClick={() => setPanel("House studies")}>House studies</button>
          <button onClick={() => setPanel("Studio guide")}>Studio guide</button>
          <StudioLink />
          <button className={styles.menu} aria-label="Open menu" onClick={() => setPanel("Menu")}>
            <svg
              width="24"
              height="20"
              viewBox="0 0 24 20"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path d="M1 6h22M1 14h22" />
            </svg>
          </button>
        </nav>
      </header>

      <main ref={scene} className={styles.scene} aria-label="Courtyard House tour">
        <div className={styles.photos}>
          {rooms.map((room, i) => (
            <Image
              key={room.src}
              src={room.src}
              alt={room.alt}
              aria-hidden={view !== i}
              fill
              sizes="100vw"
              draggable={false}
              unoptimized
              preload={i === 0}
              fetchPriority={i === 0 ? "high" : "low"}
            />
          ))}
        </div>
        <div className={styles.destinations} aria-label="Move to another room" role="group">
          {current.links.map(({ room, x, y }) => (
            <button
              key={room}
              className={styles.destination}
              aria-label={`Go to ${rooms[room].name}`}
              onClick={() => setView(room)}
              style={{ "--dx": (x - 50) / 100, "--dy": (y - 50) / 100 } as CSSProperties}
            >
              <span className={styles.beacon}>
                <ChevronUp aria-hidden="true" size={20} />
              </span>
              <span>{rooms[room].name}</span>
            </button>
          ))}
        </div>

        <div className={styles.caption}>
          <button
            className={styles.project}
            onClick={() => {
              setStudy(0);
              setPanel("House studies");
            }}
          >
            Courtyard House <ChevronDown size={16} aria-hidden="true" />
          </button>
          <div aria-live="polite" aria-atomic="true">
            <h1>{current.name}</h1>
          </div>
          <div className={styles.controls}>
            <button className={styles.circle} aria-label="Previous room" onClick={() => move(-1)}>
              <ArrowLeft size={21} />
            </button>
            <button className={styles.circle} aria-label="Next room" onClick={() => move(1)}>
              <ArrowRight size={21} />
            </button>
            <button className={styles.briefLink} onClick={() => openBrief(0)}>
              <FilePenLine size={17} aria-hidden="true" />
              View brief
            </button>
          </div>
        </div>
        <div className={styles.map}>
          <TourPlan view={view} choose={setView} />
          <button
            className={styles.mapOpen}
            aria-label="Expand floor plan"
            onClick={() => setPanel("Floor plan")}
          >
            Floor plan <Expand aria-hidden="true" size={16} />
          </button>
        </div>
        <button
          className={styles.screen}
          aria-label={immersive ? "Exit full screen" : "Full screen"}
          title={immersive ? "Exit full screen" : "Full screen"}
          onClick={toggleFullscreen}
        >
          {immersive ? <Minimize size={21} /> : <Scan size={22} />}
        </button>
      </main>

      {panel && (
        <Dialog key={panel} title={panel} close={close}>
          {panel === "Menu" && (
            <div className={styles.menuLinks}>
              <button onClick={() => setPanel("House studies")}>House studies</button>
              <button onClick={() => setPanel("Studio guide")}>Studio guide</button>
              <button onClick={() => openBrief(0)}>Design brief</button>
              <button
                onClick={() => {
                  close();
                  toggleFullscreen();
                }}
              >
                Full screen
              </button>
            </div>
          )}
          {panel === "Floor plan" && (
            <div className={styles.floor}>
              <div>
                <h3>Courtyard House</h3>
                <p>Select a space on the ground floor to see the view.</p>
                <TourPlan
                  view={view}
                  choose={(i) => {
                    setView(i);
                    close();
                  }}
                  expanded
                />
              </div>
              <div className={styles.floorRooms}>
                {rooms.map((room, i) => (
                  <button
                    key={room.name}
                    aria-pressed={view === i}
                    onClick={() => {
                      setView(i);
                      close();
                    }}
                  >
                    <Image src={room.src} alt="" width={120} height={80} unoptimized />
                    <span>{room.name}</span>
                  </button>
                ))}
                <p aria-live="polite">{current.note}</p>
              </div>
            </div>
          )}
          {panel === "House studies" && (
            <Gallery index={study} select={setStudy} brief={() => openBrief(study)} />
          )}
          {panel === "Design brief" && (
            <Brief
              project={project}
              value={drafts[project.name] ?? project.brief}
              edit={(value) => setDrafts((previous) => ({ ...previous, [project.name]: value }))}
              studies={() => setPanel("House studies")}
            />
          )}
          {panel === "Studio guide" && <Guide />}
        </Dialog>
      )}
    </div>
  );
}
