/* Carga datos de ejemplo: profesionales, pacientes y algunos turnos.
   Se puede correr varias veces: no duplica profesionales ni pacientes. */
import "dotenv/config";
import { count } from "drizzle-orm";
import { db, schema } from "../src/db";
import { aInstante, hoyAR, sumarDias, diaSemana } from "../src/lib/fechas";

const PROFESIONALES = [
  { nombre: "Dra. Valeria Ruiz", especialidad: "Odontología", duracionMin: 30, precioSena: 6000 },
  { nombre: "Dr. Martín Sosa", especialidad: "Clínica médica", duracionMin: 20, precioSena: 4000 },
  { nombre: "Lic. Camila Ortiz", especialidad: "Kinesiología", duracionMin: 45, precioSena: 5000, horaInicio: "08:00", horaFin: "14:00" },
  { nombre: "Dra. Lucía Herrera", especialidad: "Pediatría", duracionMin: 30, precioSena: 4500, dias: [1, 3, 5] },
];

const PACIENTES = [
  { nombre: "Juan Pérez", email: "juan.perez@ejemplo.com", telefono: "+54 9 11 5555-0001" },
  { nombre: "Ana Gómez", email: "ana.gomez@ejemplo.com", telefono: "+54 9 11 5555-0002" },
  { nombre: "Carlos Díaz", email: "carlos.diaz@ejemplo.com", telefono: null },
];

async function main() {
  const [{ total }] = await db.select({ total: count() }).from(schema.profesionales);
  if (total > 0) {
    console.log("ℹ️  Ya hay datos cargados: no se repite la carga");
    return;
  }

  const pros = await db.insert(schema.profesionales).values(PROFESIONALES).returning();
  const pacs = await db.insert(schema.pacientes).values(PACIENTES).returning();

  // Algunos turnos en los próximos días hábiles, con distintos estados
  let fecha = hoyAR(new Date());
  const turnos: (typeof schema.turnos.$inferInsert)[] = [];
  for (let i = 0; turnos.length < 6 && i < 14; i++) {
    fecha = sumarDias(fecha, 1);
    if (diaSemana(fecha) === 0 || diaSemana(fecha) === 6) continue;
    const pro = pros[turnos.length % 2];
    const pac = pacs[turnos.length % pacs.length];
    const inicio = aInstante(fecha, turnos.length % 2 ? "10:00" : "11:00");
    turnos.push({
      profesionalId: pro.id,
      pacienteId: pac.id,
      inicio,
      fin: new Date(inicio.getTime() + pro.duracionMin * 60_000),
      estado: (["confirmado", "pendiente", "confirmado"] as const)[turnos.length % 3],
      pagado: turnos.length % 3 !== 1,
      motivo: "Control de rutina",
    });
  }
  await db.insert(schema.turnos).values(turnos);
  console.log(`✅ Cargados ${pros.length} profesionales, ${pacs.length} pacientes y ${turnos.length} turnos`);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Error en el seed:", error);
    process.exit(1);
  });
