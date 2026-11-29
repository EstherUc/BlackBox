
import { Router } from "express";
import { isAuthenticated, isAdmin } from "../middlewares/auth.middleware.ts";
import { listAllSessions, createAdminCase, updateAdminCase, deleteAdminCase } from "../controllers/admin.controller.ts";


//todas las rutas relacionadas con admin
const adminRouter = Router();


adminRouter.use(isAuthenticated, isAdmin); //Todas las rutas de este archivo requieren iniciar sesión y tener el rol de admin
adminRouter.get("/sessions", listAllSessions);  //Consultar todas las partidas - GET /api/admin/sessions 
adminRouter.post("/cases", createAdminCase); //crear un caso nuevo - POST /api/admin/cases
adminRouter.patch("/cases/:id", updateAdminCase);  //modificar un caso - PATCH /api/admin/cases/:id 
adminRouter.delete("/cases/:id", deleteAdminCase);   //Eliminar un caso - DELETE /api/admin/cases/:id 



export default adminRouter;
