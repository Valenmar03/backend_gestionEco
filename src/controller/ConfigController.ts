import type { Request, Response } from "express";
import Configuracion from "../models/Configuracion";

const getOrCreate = async () =>
   (await Configuracion.findOne()) ?? (await Configuracion.create({}));

const format = (c: { iibbPorcentaje: number; validezPresupuestoDias: number }) => ({
   iibbPorcentaje: c.iibbPorcentaje,
   validezPresupuestoDias: c.validezPresupuestoDias,
});

export class ConfigController {
   static get = async (_req: Request, res: Response) => {
      try {
         res.json(format(await getOrCreate()));
      } catch (error) {
         res.status(500).json({ status: "error", message: "Hubo un error al obtener la configuración" });
      }
   };

   static update = async (req: Request, res: Response) => {
      try {
         const config = await getOrCreate();
         const { iibbPorcentaje, validezPresupuestoDias } = req.body;
         if (iibbPorcentaje !== undefined) config.iibbPorcentaje = iibbPorcentaje;
         if (validezPresupuestoDias !== undefined) config.validezPresupuestoDias = validezPresupuestoDias;
         await config.save();
         res.json(format(config));
      } catch (error) {
         res.status(500).json({ status: "error", message: "Hubo un error al guardar la configuración" });
      }
   };
}
