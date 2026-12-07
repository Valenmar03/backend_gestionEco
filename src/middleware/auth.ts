import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import User, { IUser } from "../models/User";

declare global {
    namespace Express {
        interface Request {
            user?: IUser
        }
    }
}

const unauthorized = (res: Response) => {
   res.status(401).send("No autorizado");
};

export const authenticate = async (
   req: Request,
   res: Response,
   next: NextFunction
) => {
   const bearer = req.headers.authorization;
   if (!bearer || !bearer.startsWith("Bearer ")) {
      unauthorized(res);
      return;
   }

   const token = bearer.split(" ")[1];
   if (!token) {
      unauthorized(res);
      return;
   }

   let decoded: string | jwt.JwtPayload;
   try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
   } catch {
      // Token inválido, vencido o mal firmado: cortar acá, nunca seguir a la ruta
      unauthorized(res);
      return;
   }

   if (typeof decoded !== "object" || !decoded.id) {
      unauthorized(res);
      return;
   }

   try {
      const user = await User.findById(decoded.id).select("userName");
      if (!user) {
         unauthorized(res);
         return;
      }
      req.user = user;
   } catch (error) {
      next(error);
      return;
   }

   next();
};
