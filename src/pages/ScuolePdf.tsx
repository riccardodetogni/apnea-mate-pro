import scuoleAsset from "@/assets/apneamate-scuole.pdf.asset.json";

// Public page that embeds the "Apnea Mate - Scuole" PDF.
// Reachable at /apneamate-scuole.pdf.
const ScuolePdf = () => {
  return (
    <div className="fixed inset-0 bg-background">
      <iframe
        src={scuoleAsset.url}
        title="Apnea Mate - Scuole"
        className="h-full w-full border-0"
      />
    </div>
  );
};

export default ScuolePdf;
