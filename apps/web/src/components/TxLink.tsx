import { explorerTx } from "../format.ts";

export function TxLink({ hash, network }: { hash: string; network: string }) {
  return (
    <a className="tx" href={explorerTx(hash, network)} target="_blank" rel="noreferrer" title={`Open ${hash} on stellar.expert`}>
      tx {hash.slice(0, 4)}…
    </a>
  );
}
