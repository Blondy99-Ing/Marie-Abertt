"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button, Modal } from "@/components/ui";
import { resetDemo } from "@/lib/store";

export function ResetButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button icon={RotateCcw} onClick={() => setOpen(true)}>
        Réinitialiser la simulation
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Réinitialiser la simulation ?"
        size="sm"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Annuler</Button>
            <Button variant="danger" icon={RotateCcw} onClick={() => (setOpen(false), resetDemo())}>
              Réinitialiser
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted">Toutes vos saisies seront effacées et les données de départ rechargées.</p>
      </Modal>
    </>
  );
}
