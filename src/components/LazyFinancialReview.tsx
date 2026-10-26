import { RepricerPricingEditor } from "./RepricerPricingEditor";
import type { Product, Workspace } from "../domain/types";
import { useListingDetails } from "../useListingDetails";
import { RepricerFinancialReview } from "./RepricerFinancialReview";
import { Modal } from "./Shared";
export function LazyFinancialReview(props: {
  workspace: Workspace;
  product: Product;
  busy: boolean;
  onSave: (action: unknown) => Promise<unknown>;
  onClose: () => void;
}) {
  const details = useListingDetails(props.workspace, [props.product.id]);
  if (details.busy || details.error)
    return (
      <Modal title="Review financial model" onClose={props.onClose}>
        {details.error ? (
          <p role="alert">
            {details.error} <button onClick={details.retry}>Retry model</button>
          </p>
        ) : (
          <p role="status">Loading current financial model…</p>
        )}
      </Modal>
    );
  return <RepricerFinancialReview {...props} workspace={details.workspace} />;
}

export function LazyPricingEditor(props: {
  workspace: Workspace;
  product: Product;
  busy: boolean;
  onSave: (action: unknown) => Promise<boolean>;
  onClose: () => void;
}) {
  const details = useListingDetails(props.workspace, [props.product.id]);
  if (details.busy || details.error)
    return (
      <Modal title="Edit listing prices" onClose={props.onClose}>
        {details.error ? (
          <p role="alert">
            {details.error}{" "}
            <button onClick={details.retry}>Retry pricing</button>
          </p>
        ) : (
          <p role="status">Loading current pricing inputs…</p>
        )}
      </Modal>
    );
  return <RepricerPricingEditor {...props} workspace={details.workspace} />;
}
