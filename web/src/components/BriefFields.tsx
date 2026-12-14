export function briefReady(productType: string, whatWentWrong: string, stepsToReproduce: string): boolean {
  return productType.trim().length >= 2 && whatWentWrong.trim().length >= 15 && stepsToReproduce.trim().length >= 15;
}

export function BriefFields({
  productType,
  whatWentWrong,
  stepsToReproduce,
  productSection,
  onProductType,
  onWhatWentWrong,
  onSteps,
}: {
  productType: string;
  whatWentWrong: string;
  stepsToReproduce: string;
  productSection?: string;
  onProductType: (value: string) => void;
  onWhatWentWrong: (value: string) => void;
  onSteps: (value: string) => void;
}) {
  return (
    <>
      <label className="field">Product name
        <input value={productType} onChange={(event) => onProductType(event.target.value)} placeholder="Name of the product" />
        <span className="hint">The product’s name, not a section such as Billing. {productType.trim().length}/2</span>
      </label>
      {productSection != null && <p><strong>Product section: </strong>{productSection}</p>}
      <label className="field">What went wrong
        <textarea value={whatWentWrong} onChange={(event) => onWhatWentWrong(event.target.value)} placeholder="What failed, and what the customer expected instead" />
        <span className="hint">{whatWentWrong.trim().length}/15</span>
      </label>
      <label className="field">Steps to reproduce
        <textarea value={stepsToReproduce} onChange={(event) => onSteps(event.target.value)} placeholder="Number the steps a developer can follow" />
        <span className="hint">{stepsToReproduce.trim().length}/15</span>
      </label>
    </>
  );
}
