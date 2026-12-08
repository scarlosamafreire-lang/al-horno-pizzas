import { ruta, param } from "@/server/http";
import { panel } from "@/server/consultas";
export const GET = ruta("panel.ver", async ({ req }) => panel({ desde: param(req, "desde") ?? undefined, hasta: param(req, "hasta") ?? undefined }));
