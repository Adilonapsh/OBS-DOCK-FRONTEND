import type { Metadata } from "next";
import ObsController from "./components/ObsController";

export const metadata: Metadata = {
  title: "OBS Controller",
  description: "Kontrol OBS Studio: streaming, recording, virtual cam, replay buffer, scene switcher, dan source toggler.",
};

export default function ObsControllerPage() {
  return <ObsController />;
}
