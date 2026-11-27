const STEPS = ["Cek Kelayakan", "Tentang Bapak", "Kenalan dengan PLP", "Review & Submit"];

// Frameless extension: V01.3 has no onboarding frame. Built from the mobile
// nav indicator (inverse 2px bar) and the 13px secondary meta line.
export function OnboardingProgress({ step }: { step: 1 | 2 | 3 | 4 }) {
  return (
    <div aria-label="Progress onboarding" className="plp-m-steps">
      <p className="plp-m-steps-meta">
        Langkah {step} dari 4 · <strong>{STEPS[step - 1]}</strong>
      </p>
      <ol className="plp-m-steps-track">
        {STEPS.map((label, index) => (
          <li
            key={label}
            data-state={index + 1 < step ? "done" : index + 1 === step ? "current" : "todo"}
            aria-current={index + 1 === step ? "step" : undefined}
          >
            <span className="sr-only">{label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
