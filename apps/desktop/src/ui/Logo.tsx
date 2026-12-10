import logo from "../assets/logo.png";
import { useEdition } from "../app/edition";

/** Nameplate in the nav: the logo bitmap, the edition line and a double rule. On the rail, the logo alone. */
export function Logo() {
  const edition = useEdition();
  return (
    <div className="rule-double pb-4 max-[1279px]:pb-3">
      {/* Whole-pixel heights (the bitmap is 640x610): a half-pixel logo put every nav rule under it
          on a half pixel, and the AppImage's WebKit left the old item's rule painted after a click. */}
      <img src={logo} alt="Royale Gambit" className="mx-auto block h-38 w-auto max-[1279px]:h-[53px]" draggable={false} />
      <p className="label mt-2 text-center text-ink-2 max-[1279px]:hidden">
        Ultimate · {edition === "day" ? "Day" : "Night"} Edition
      </p>
    </div>
  );
}
