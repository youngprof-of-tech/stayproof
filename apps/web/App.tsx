import {
  BellRing,
  Building2,
  ClipboardCheck,
  PackageCheck,
  RadioTower,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "./Brand";
import { Workspace } from "./Workspace";

const products = [
  {
    id: "verify",
    eyebrow: "StayProof Verify",
    title: "Every asset accounted for.",
    description:
      "Register valuable equipment, document its condition and manage inspections across your properties.",
    icon: PackageCheck,
  },
  {
    id: "guard-lite",
    eyebrow: "StayProof Guard Lite",
    title: "An extra layer of awareness.",
    description:
      "Monitor supported asset tags and review potential tamper or device-health events.",
    note: "Hardware-assisted capabilities require physical validation.",
    icon: RadioTower,
  },
];

function ApartmentIllustration() {
  return (
    <div
      className="apartment-visual"
      aria-label="Illustration of a documented shortlet living room"
    >
      <div className="visual-copy">
        <span className="visual-kicker">
          <ShieldCheck size={16} /> Built for accountable stays
        </span>
        <h1>
          Know what belongs.
          <br />
          Know what changed.
        </h1>
        <p>
          One clear record for valuable assets, condition checks and operational
          follow-through.
        </p>
      </div>
      <div className="room" aria-hidden="true">
        <div className="room-window">
          <span />
          <span />
        </div>
        <div className="room-art">SP</div>
        <div className="room-tv">
          <span />
        </div>
        <div className="room-console" />
        <div className="room-sofa">
          <span />
          <span />
        </div>
        <div className="room-table" />
        <div className="room-plant">
          <span />
          <i />
        </div>
      </div>
      <div className="asset-badges" aria-label="Illustrative product statuses">
        <span>
          <PackageCheck size={16} />
          <b>PS5</b> Registered
        </span>
        <span>
          <ClipboardCheck size={16} />
          <b>Inspection</b> Completed
        </span>
        <span>
          <Building2 size={16} />
          <b>Asset records</b> Organized
        </span>
      </div>
    </div>
  );
}

export function App() {
  return (
    <div className="site-shell">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className="site-header">
        <div className="header-inner">
          <a href="/" className="brand-link" aria-label="StayProof home">
            <Brand />
          </a>
          <nav aria-label="Product information">
            <a href="#verify">Verify</a>
            <a href="#guard-lite">Guard Lite</a>
          </nav>
        </div>
      </header>
      <main id="main">
        <section className="auth-layout">
          <ApartmentIllustration />
          <Workspace />
        </section>
        <section className="product-strip" aria-label="StayProof products">
          {products.map(
            ({ id, eyebrow, title, description, note, icon: Icon }) => (
              <article key={id} id={id} className="product-card">
                <div className="product-icon">
                  <Icon size={20} />
                </div>
                <div>
                  <p className="eyebrow">{eyebrow}</p>
                  <h2>{title}</h2>
                  <p>{description}</p>
                  {note && (
                    <p className="product-note">
                      <BellRing size={14} />
                      {note}
                    </p>
                  )}
                </div>
              </article>
            ),
          )}
        </section>
      </main>
      <footer>
        <Brand compact />
        <span>Clear records for confident operations.</span>
      </footer>
    </div>
  );
}
