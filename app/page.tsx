"use client";

import Image from "next/image";
import { useRef, useState } from "react";

const houses = [
  ["court", "Courtyard House", "Design a two-story concrete home with oak screens, a shaded terrace and an olive tree beside the steps."],
  ["view0", "Pine Retreat", "Set a dark timber cabin among the pines. Give it a steep roof and a double-height window facing the forest."],
  ["view1", "Villa Sol", "Create a white Mediterranean villa with arched openings, flowering vines and a pool along the terrace."],
];

function Arrow({ angle = 0 }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" style={{transform: `rotate(${angle}deg)`}}><path d="M3 12h17m-7-7 7 7-7 7"/></svg>;
}

export default function Home() {
  const [index, select] = useState(0);
  const [brief, edit] = useState("");
  const modal = useRef<HTMLDialogElement>(null);
  const [file, name, prompt] = houses[index];
  const start = () => modal.current?.showModal();

  return (
    <main id="overview">
      <header>
        <a className="brand" href="#overview"><Image src="/arko.svg" alt="" width={38} height={38}/>Arko</a>
        <nav><a href="#overview">Overview</a><a href="#workflow">How it works</a><a href="#faq">FAQ</a></nav>
        <button className="primary" onClick={start}>Get started <Arrow angle={-45}/></button>
      </header>
      <section className="hero">
        <div className="intro">
          <h1>From idea to<br/>3D space.</h1>
          <p>Arko turns simple prompts and 2D floor plans into interactive 3D spaces with AI.</p>
          <div className="actions">
            <button className="primary" onClick={start}>Start a brief <Arrow/></button>
            <a href="#workflow">How it works <Arrow angle={90}/></a>
          </div>
        </div>
        <figure>
          <Image key={file} src={`/${file}.webp`} alt={prompt} width={1536} height={1024} unoptimized preload/>
          <figcaption>
            <button aria-label="Previous design" onClick={()=>select((index+houses.length-1)%houses.length)}><Arrow angle={180}/></button>
            <span aria-live="polite"><small>0{index+1} / 03</small>{name}</span>
            <button aria-label="Next design" onClick={()=>select((index+1)%houses.length)}><Arrow/></button>
          </figcaption>
        </figure>
      </section>
      <section className="details" id="workflow">
        <h2>How it works</h2>
        <div>
          <h3>Describe the space</h3>
          <p>Write a few lines about the rooms, materials and light you have in mind. If you already have a 2D floor plan, Arko can use its layout as a starting point.</p>
          <blockquote>“{prompt}”</blockquote>
          <button onClick={()=>{edit(prompt);start()}}>Use this example <Arrow angle={-45}/></button>
          <h3>Explore in 3D</h3>
          <p>Arko uses AI to build an interactive model. Walk through the rooms, check sightlines and see how the spaces connect.</p>
        </div>
      </section>
      <section className="details" id="faq">
        <h2>FAQ</h2>
        <div>
          <details><summary>Do I need a floor plan?</summary><p>No. Start with a description of what you want to build and how you’ll use the space.</p></details>
          <details><summary>Can I generate a model here?</summary><p>This preview shows three concept illustrations. You can write and download a brief here. Floor plan uploads and 3D generation require the Arko design platform.</p></details>
          <details><summary>Where is my brief stored?</summary><p>Your text stays in this tab until you reload or leave the page. Download a copy to keep it on your device.</p></details>
        </div>
      </section>
      <dialog ref={modal} aria-labelledby="title">
        <button className="close" aria-label="Close" onClick={()=>modal.current?.close()}>×</button>
        <h2 id="title">Design brief</h2>
        <label htmlFor="brief">Describe your space</label>
        <textarea id="brief" rows={6} value={brief} placeholder={prompt} onChange={e=>edit(e.target.value)}/>
        <button onClick={()=>edit(prompt)}>Use {name} example</button>
        <p>Save a text copy to your device. This preview doesn’t generate models.</p>
        <button className="primary" disabled={!brief.trim()} onClick={()=>{
          const link = document.createElement("a");
          link.href = "data:text/plain;charset=utf-8,"+encodeURIComponent(brief);
          link.download = "arko-brief.txt";
          link.click();
        }}>Download brief <Arrow angle={90}/></button>
      </dialog>
    </main>
  );
}
