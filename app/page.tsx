"use client";

import Link from "next/link";
import Image from "next/image";
import { useRef, useState } from "react";

const houses = [
  ["court", "Courtyard House", "Design a two-story concrete home with oak screens, a shaded terrace and an olive tree beside the steps."],
  ["view0", "Pine Retreat", "Set a dark timber cabin among the pines. Give it a steep roof and a double-height window facing the forest."],
  ["view1", "Villa Sol", "Create a white Mediterranean villa with arched openings, flowering vines and a pool along the terrace."],
];

const rooms = [
  ["Living room", "29%", "76%", "The glass wall runs the length of the sofa. Slide it open and the terrace becomes part of the living room."],
  ["Kitchen", "42%", "26%", "The sink sits at the end of the island, facing the tree across the courtyard."],
  ["Courtyard", "81%", "60%", "From beneath the olive tree, you can see both rooms through the glass."],
];

function Arrow({ angle = 0 }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" style={{transform: `rotate(${angle}deg)`}}><path d="M3 12h17m-7-7 7 7-7 7"/></svg>;
}

export default function Home() {
  const [view, setView] = useState(0);
  const [index, select] = useState(0);
  const [brief, edit] = useState("");
  const modal = useRef<HTMLDialogElement>(null);
  const [file, name, prompt] = houses[index];
  const start = () => modal.current?.showModal();

  return (
    <main id="overview">
      <header>
        <a className="brand" href="#overview"><Image src="/arko.svg" alt="" width={38} height={38}/>Arko</a>
        <nav><a href="#overview">Exterior studies</a><a href="#tour">Floor plan tour</a></nav>
        <Link className="primary" href="/studio">Open studio <Arrow angle={-45}/></Link>
      </header>
      <section className="hero">
        <div className="intro">
          <h1>From idea to<br/>3D space.</h1>
          <p>Draw walls, arrange furniture, and explore your space in 3D right in your browser.</p>
          <div className="actions">
            <Link className="primary" href="/studio">Floor plan to 3D <Arrow/></Link>
            <button onClick={()=>{edit(prompt);start()}}>View brief <Arrow angle={-45}/></button>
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
      <section id="tour" aria-labelledby="tour-title">
        <div className="heading">
          <h2 id="tour-title">Inside Courtyard House</h2>
          <p>“I want to see the olive tree from the sofa and the kitchen sink.”</p>
        </div>
        <div className="study">
          <div className="drawing">
            <div className="plan">
              <Image src="/plan.svg" alt="L-shaped ground floor wrapping around an olive tree" width={400} height={300}/>
              {rooms.map(([room,x,y],i)=>(
                <button key={room} className="pin" style={{left:x,top:y}} aria-label={room} aria-pressed={view===i} onClick={()=>setView(i)}>{i+1}</button>
              ))}
            </div>
            <p>Select a point on the ground floor to see the view.</p>
          </div>
          <div className="photo">
            <Image key={view} src={`/room${view}.webp`} alt={rooms[view][3]} width={1536} height={1024} unoptimized/>
            <div className="switcher">
              <span aria-live="polite">{view+1} &nbsp; / &nbsp; {rooms[view][0]}</span>
              <button aria-label="Previous room" onClick={()=>setView((view+2)%3)}><Arrow angle={180}/></button>
              <button aria-label="Next room" onClick={()=>setView((view+1)%3)}><Arrow/></button>
            </div>
          </div>
        </div>
        <div className="note">
          <p>{rooms[view][3]}</p>
          <button onClick={()=>{edit(houses[0][2]+" Keep the olive tree in view from the sofa and the kitchen sink.");start()}}>Adapt this brief <Arrow angle={-45}/></button>
        </div>
      </section>
      <footer><a className="brand" href="#overview"><Image src="/arko.svg" alt="" width={34} height={34}/>Arko</a><a href="#overview">Back to top <Arrow angle={-90}/></a></footer>
      <dialog ref={modal} aria-labelledby="title">
        <button className="close" aria-label="Close" onClick={()=>modal.current?.close()}>×</button>
        <h2 id="title">Design brief</h2>
        <label htmlFor="brief">Describe your space</label>
        <textarea id="brief" rows={6} maxLength={1000} value={brief} placeholder={prompt} onChange={e=>edit(e.target.value)}/>
        <button onClick={()=>edit(prompt)}>Use {name} example</button>
        <p>AI can draft a single floor from bedroom and bathroom counts or change the furniture in Courtyard House. Review the proposal in the studio.</p>
        <div className="actions">
        <Link className="primary" href="/studio#design" onClick={()=>sessionStorage.setItem("arko-brief",brief.trim())}>Edit with AI <Arrow/></Link>
        <button disabled={!brief.trim()} onClick={()=>{
          const link = document.createElement("a");
          link.href = "data:text/plain;charset=utf-8,"+encodeURIComponent(brief);
          link.download = "arko-brief.txt";
          link.click();
        }}>Download brief <Arrow angle={90}/></button>
        </div>
      </dialog>
    </main>
  );
}

