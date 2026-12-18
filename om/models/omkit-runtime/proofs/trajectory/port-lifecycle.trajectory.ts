import { machine, om } from "../../landmarks.ts";
import { OmkitMap } from "../../map.ts";

export const PortLifecycle = OmkitMap.trajectory("Start and stop a server", {
  desc: "An om starts a server and waits until it answers. When the run ends, the server is killed and its port is free again.",
}).path("the server answers, then goes away with the run", (p) =>
  p
    .from(om.engine)
    .to(om.programs, "command(): start the server")
    .to(machine.program, "starts it")
    .from(om.engine)
    .to(om.healthcheck, "healthcheck(): wait for it")
    .to(machine.program, "tries its port until it answers")
    .from(om.engine)
    .to(om.programs, "the run ends: stop everything")
    .to(machine.program, "kills it, freeing the port")
);
