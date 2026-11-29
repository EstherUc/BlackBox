import { Router, type Request, type Response} from "express";
import authRouter from "./auth.routes.ts";
import caseRouter from "./case.routes.ts";
import sessionRouter from "./session.routes.ts";
import adminRouter from "./admin.routes.ts";



//enrutador principal
const router = Router();

//ruta para comprobar que la API responde
router.get("/health", (req: Request, res: Response) => {
  res.json({ message: "La API está funcionando" });
});



router.use("/auth", authRouter); //todas las rutas de autentificación empezarán por /api/auth
router.use("/cases", caseRouter); //todas las rutas de casos empezarán por /api/cases
router.use("/sessions", sessionRouter); //todas las rutas de partidas empezarán por /api/sessions 
router.use("/admin", adminRouter); //todas las rutas para el administrador empezapán por /api/admin



export default router;