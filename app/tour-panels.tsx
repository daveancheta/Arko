import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, Download, FilePenLine, Plus, RotateCcw, X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { studies } from "./house-studies";
import styles from "./landing.module.css";
export type Panel = "Floor plan" | "House studies" | "Design brief" | "Studio guide" | "Menu";

export function Dialog({
  title,
  close,
  children,
}: {
  title: Panel;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      className={styles.panel}
      data-panel={title}
      ref={ref}
      aria-labelledby="panel-title"
      onCancel={close}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className={styles.sheet}>
        <div className={styles.panelBar}>
          <h2 id="panel-title">{title}</h2>
          <button
            className={styles.close}
            onClick={close}
            aria-label={`Close ${title.toLowerCase()}`}
          >
            <X size={22} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function StudioLink() {
  return (
    <Link className={styles.studioLink} href="/studio" prefetch={false}>
      Open studio <ArrowUpRight size={18} aria-hidden="true" />
    </Link>
  );
}

type Study = (typeof studies)[number];

export function Gallery({
  index,
  select,
  brief,
}: {
  index: number;
  select: (i: number) => void;
  brief: () => void;
}) {
  const [detail, setDetail] = useState(0);
  const study = studies[index];
  function choose(i: number) {
    select(i);
    setDetail(0);
  }
  return (
    <>
      <div className={styles.studyPicker}>
        {studies.map((house, i) => (
          <button key={house.name} aria-pressed={index === i} onClick={() => choose(i)}>
            {house.name}
          </button>
        ))}
      </div>
      <div className={styles.gallery}>
        <div className={styles.exterior}>
          <Image src={study.image} alt={study.alt} width={1536} height={1024} unoptimized />
          {study.details.map(({ title, x, y }, i) => (
            <button
              key={title}
              style={{ left: x + "%", top: y + "%" }}
              aria-label={title}
              aria-pressed={i === detail}
              onClick={() => setDetail(i)}
            >
              <Plus size={17} />
            </button>
          ))}
        </div>
        <div aria-live="polite" className={styles.studyInfo}>
          <h3>{study.name}</h3>
          <p>{study.concept}</p>
          <div>
            <strong>{study.details[detail].title}</strong>
            <p>{study.details[detail].text}</p>
          </div>
          <button className={styles.darkButton} onClick={brief}>
            View brief <FilePenLine size={17} />
          </button>
        </div>
      </div>
    </>
  );
}

export function Brief({
  project,
  value,
  edit,
  studies,
}: {
  project: Study;
  value: string;
  edit: (text: string) => void;
  studies: () => void;
}) {
  const [storageError, setStorageError] = useState(false);
  function downloadBrief() {
    const notes = [
      project.name + " — Design brief",
      project.concept,
      "Floor plan request\n" + value.trim(),
      "Materials\n" + project.finishes,
      ...project.details.map(({ title, text }) => title + "\n" + text),
    ];
    const file = document.createElement("a");
    file.href = "data:text/plain;charset=utf-8," + encodeURIComponent(notes.join("\n\n"));
    file.download = "arko-brief.txt";
    file.click();
  }
  return (
    <div className={styles.brief}>
      <button className={styles.switchStudy} onClick={studies}>
        <Image src={project.image} width={88} height={59} alt="" />
        {project.name} <ChevronDown size={18} aria-hidden="true" />
      </button>
      <p>{project.concept}</p>
      <label htmlFor="brief">Your floor plan request</label>
      <textarea
        id="brief"
        rows={4}
        maxLength={1000}
        placeholder={project.brief}
        value={value}
        onChange={(event) => edit(event.target.value)}
      />
      <button className={styles.reset} onClick={() => edit(project.brief)}>
        <RotateCcw aria-hidden="true" size={15} /> Use {project.name} example
      </button>
      <p>
        The AI editor can draft a single floor or change the furniture. It requires a model
        download. Download the brief to keep the house notes with your request.
      </p>
      {storageError && (
        <p role="alert">Browser storage is unavailable. Download the brief to keep a copy.</p>
      )}
      <div className={styles.actions}>
        <Link
          className={styles.darkButton}
          aria-disabled={!value.trim()}
          href="/studio#design"
          prefetch={false}
          onClick={(event) => {
            if (!value.trim()) return event.preventDefault();
            try {
              sessionStorage.setItem("arko-brief", value.trim());
            } catch {
              event.preventDefault();
              setStorageError(true);
            }
          }}
        >
          Edit with AI <ArrowUpRight aria-hidden="true" size={18} />
        </Link>
        <button disabled={!value.trim()} onClick={downloadBrief}>
          <Download aria-hidden="true" size={17} /> Download brief
        </button>
      </div>
    </div>
  );
}

const guide = [
  {
    title: "Draw to scale",
    image: "/studio-plan.webp",
    alt: "Studio floor plan showing rooms, a driveway and a pool.",
    text: "Open a sample or choose New plan to enter your lot dimensions. Drag to draw a room, add doors and windows, then use + Floor for another storey.",
  },
  {
    title: "Furnish rooms",
    image: "/studio-interior.webp",
    alt: "An open-top view of the furnished Courtyard House studio model.",
    text: "Choose a piece from the object library and place it on the plan. Select Interior to lift the roof and check how much space you have to move around.",
  },
  {
    title: "Walk inside",
    image: "/studio-walk.webp",
    alt: "A view from inside the model looking down the kitchen island.",
    text: "Choose Walk and tap a spot on the plan to stand there. Drag to look around and use the arrow keys or on-screen controls to move. Compare daylight and dusk under Lighting.",
  },
];

export function Guide() {
  const [index, setIndex] = useState(0);
  const step = guide[index];
  return (
    <div className={styles.guide}>
      <div>
        <h3>Floor plans in 3D</h3>
        <p>
          Draw and explore a home in your browser. The studio opens with an editable sample. The
          tour photos are design references.
        </p>
        <div className={styles.chapters}>
          {guide.map(({ title }, i) => (
            <button key={title} onClick={() => setIndex(i)} aria-pressed={index === i}>
              {title}
            </button>
          ))}
        </div>
        <p aria-live="polite">{step.text}</p>
        <StudioLink />
      </div>
      <Image
        key={step.image}
        src={step.image}
        alt={step.alt}
        width={index === 0 ? 1200 : 1172}
        height={index === 0 ? 950 : 860}
        unoptimized
      />
      <div className={styles.help}>
        <details>
          <summary>Do I need to install anything?</summary>
          <p>
            The studio runs in the browser. WebGL 2 enables the detailed 3D view. Only AI editing
            needs a separate model download.
          </p>
        </details>
        <details>
          <summary>How does AI editing work?</summary>
          <p>
            On a device with WebGPU, download Standard (about 1 GB) or Advanced (about 2.3 GB). The
            model runs on your device. Try “Turn room 1 into a home office” or ask for a single
            floor with one to four bedrooms and one or two bathrooms. Review the result before
            applying it.
          </p>
        </details>
        <details>
          <summary>How do I save my design?</summary>
          <p>
            Export before closing or reloading the tab. The editable plan lasts for this session.
            Choose PNG for an image, GLB for a 3D model with materials, or OBJ for geometry in
            metres.
          </p>
        </details>
      </div>
    </div>
  );
}
