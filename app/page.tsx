import localFont from "next/font/local";
import { HouseTour } from "./showcase";

const instrument = localFont({
  src: "../node_modules/@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2",
  weight: "400 700",
  display: "swap",
});

export default function Home() {
  return <HouseTour fontClass={instrument.className} />;
}
