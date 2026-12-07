import { Router } from "express";
import { AuthController } from "../controller/AuthController";
import { body } from "express-validator";
import { handleInputErrors } from "../middleware/validation";
import { authenticate } from "../middleware/auth";

const router = Router();

// Solo un usuario ya logueado puede crear otra cuenta (antes era público)
router.post(
   "/create-account",
   authenticate,
   body("userName")
      .notEmpty()
      .withMessage("El nombre de usuario no puede ser vacio")
      .isLength({ max: 20, min: 4 })
      .withMessage("El nombre de usuario debe tener entre 4 y 20 caracteres"),
   body("password")
      .notEmpty()
      .isLength({ min: 8 })
      .withMessage("La contraseña debe tener mas de 8 caracteres"),
   body("confirmPassword")
      .notEmpty()
      .custom((value, { req }) => {
         if (value !== req.body.password) {
            throw new Error("Las contraseñas no coinciden");
         }
         return true;
      }),
   handleInputErrors,
   AuthController.createAccount
);

router.post("/login", 
   body("userName")
      .notEmpty()
      .withMessage("El nombre de usuario no puede ser vacio"),
   body("password")
      .notEmpty()
      .withMessage("La contraseña no puede ser vacia"),
   handleInputErrors,
   AuthController.login
)


router.get("/user",
   authenticate,
   AuthController.user
)

export default router;
