import { NextRequest, NextResponse } from "next/server";
import { isValidCronSecret } from "@/lib/cron-auth";
import { runActivityReminders } from "@/lib/activities/notifications";

/**
 * Rappels des activites recurrentes (echeance proche, rappel avant echeance,
 * retards, escalades) — idempotent, appelable a n'importe quelle frequence.
 * Le traitement quotidien (daily-checks) l'execute deja une fois par jour ;
 * l'alerte « echeance proche » (1 h avant, par defaut) n'est ponctuelle que si
 * cette adresse est appelee au moins toutes les heures. Le forfait Vercel
 * Hobby limite les taches planifiees a une par jour : un declencheur horaire
 * doit donc etre externe (ex. workflow GitHub planifie), avec le meme en-tete
 * « Authorization: Bearer <CRON_SECRET> ».
 */
export async function GET(request: NextRequest) {
  if (!isValidCronSecret(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const result = await runActivityReminders();
  return NextResponse.json(result);
}
