import Image from "next/image";
import { GUIDE_PHONE_SCREENSHOT_SIZE, GUIDE_SCREENSHOTS, GUIDE_SCREENSHOT_SIZE } from "./guide-screenshots";
import { cn } from "@/lib/utils";
import { GuideDeviceSwitch } from "./guide-device-switch";

/**
 * Capture d'ecran annotee du guide + legende de ses reperes. Cliquer
 * l'image l'ouvre en taille reelle dans un nouvel onglet. Si une variante
 * telephone `${id}-mobile` existe, une bascule ordinateur/telephone est affichee.
 */
export function GuideFigure({ id, deviceSwitch = true }: { id: string; deviceSwitch?: boolean }) {
  const mobileId = `${id}-mobile`;
  if (deviceSwitch && GUIDE_SCREENSHOTS[mobileId]) {
    return <GuideDeviceSwitch desktop={<GuideFigure id={id} deviceSwitch={false} />} phone={<GuideFigure id={mobileId} deviceSwitch={false} />} />;
  }
  const shot = GUIDE_SCREENSHOTS[id];
  const src = `/guide/${id}.jpg`;
  const phone = shot.device === "phone";
  const size = phone ? GUIDE_PHONE_SCREENSHOT_SIZE : GUIDE_SCREENSHOT_SIZE;
  return (
    <figure className="space-y-3 rounded-lg border bg-card p-3 sm:p-4">
      <a href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border" title="Ouvrir en taille réelle">
        <Image
          src={src}
          alt={`Capture d'écran : ${shot.title}`}
          width={size.width}
          height={size.height}
          sizes={phone ? "(min-width: 1024px) 18vw, (min-width: 640px) 45vw, 90vw" : "(min-width: 1024px) 70vw, 100vw"}
          className="h-auto w-full"
        />
      </a>
      <figcaption className="space-y-2">
        <div className="text-sm">
          <span className="font-semibold">{shot.title}.</span> <span className="text-muted-foreground">{shot.caption}</span>
        </div>
        {shot.markers.length > 0 && (
          <ol className={cn("grid gap-x-6 gap-y-1.5 text-sm", !phone && "md:grid-cols-2")}>
            {shot.markers.map((label, i) => (
              <li key={label} className="flex items-start gap-2">
                <span className="inline-grid h-5 w-5 shrink-0 place-items-center rounded-full bg-warning font-mono text-[0.7rem] font-bold text-white">
                  {i + 1}
                </span>
                <span>{label}</span>
              </li>
            ))}
          </ol>
        )}
      </figcaption>
    </figure>
  );
}
