import { Router } from "express";
import { body } from "express-validator";
import { ConfigController } from "../controller/ConfigController";
import { handleInputErrors } from "../middleware/validation";
import { authenticate } from "../middleware/auth";

const router = Router();

router.use(authenticate);

router.get("/", ConfigController.get);

router.put(
   "/",
   body("iibbPorcentaje")
      .optional()
      .isFloat({ min: 0, max: 100 })
      .withMessage("IIBB debe ser un porcentaje entre 0 y 100"),
   body("validezPresupuestoDias")
      .optional()
      .isInt({ min: 1 })
      .withMessage("Los días de validez deben ser un entero mayor a 0"),
   handleInputErrors,
   ConfigController.update
);

export default router;
