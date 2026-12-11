"use client";

import { useState } from "react";

// Only exists while the browser tests run, see next.config.ts.
export default function ErrorTestPage() {
  const [hasFailed, setHasFailed] = useState(false);
  if (hasFailed) throw new Error("On purpose");
  return (
    <main>
      <button type="button" onClick={() => setHasFailed(true)}>
        Fail
      </button>
    </main>
  );
}
