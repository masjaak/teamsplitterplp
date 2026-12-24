import { Link } from "@tanstack/react-router";
import { PLP_HUB_HOME } from "@/lib/plp-hub";

const SQUADS = [
  "Kerja Bakti Turtle",
  "Absen Finger Lord",
  "Jemuran Split Push",
  "Nasi Pandang Jungler",
  "Ketua RT Goldlane",
  "Rapat Dadakan",
  "Remote TV Recall",
  "Bangun Pagi Winstreak",
  "Tagihan Turret",
];

// The order PLP HUB itself gives on its sign-in page.
const STEPS = [
  "Daftar di sini pakai Gmail.",
  "Tunggu verifikasi admin.",
  "Masuk ke PLP HUB dengan Gmail yang sama. Profil dan kartumu tersambung otomatis.",
];

export function LandingHub() {
  return (
    <section className="plp-release-a plp-a-hub" id="hub" aria-labelledby="hub-title">
      <div className="plp-a-hub-copy">
        <p className="plp-a-eyebrow">PLP HUB</p>
        <h2 id="hub-title">
          URUSAN SQUAD,
          <br />
          BERES DI HUB.
        </h2>
        <p>Squad, turnamen, event, dan kartu pemain komunitas ada di satu tempat.</p>
        <ol className="plp-a-hub-steps" aria-label="Cara masuk PLP HUB">
          {STEPS.map((step, index) => (
            <li key={step}>
              <span aria-hidden="true">{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
        <div className="plp-a-hub-actions">
          <a className="plp-a-button" href={PLP_HUB_HOME} target="_blank" rel="noopener">
            Masuk PLP HUB
            <span className="sr-only"> (buka tab baru)</span>
          </a>
          <Link to="/sign-up">Belum member? Daftar dulu</Link>
        </div>
      </div>
      <figure className="plp-a-hub-squads">
        <div>
          {SQUADS.map((name) => (
            <img
              key={name}
              src={`/team-logos/optimized/${name}.webp`}
              alt=""
              width={160}
              height={160}
              loading="lazy"
              decoding="async"
            />
          ))}
        </div>
        <figcaption>Sebagian squad PLP</figcaption>
      </figure>
    </section>
  );
}
