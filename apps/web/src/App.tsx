import { useEffect, useState, type FormEvent } from "react";
import { getJson, type Config } from "./api.ts";
import { AgentPage } from "./pages/AgentPage.tsx";
import { SellerPage } from "./pages/SellerPage.tsx";
import { NetworkPage } from "./pages/NetworkPage.tsx";
import { WalletPage } from "./pages/WalletPage.tsx";
import { HowWeDetect } from "./pages/HowWeDetect.tsx";
import { Link, navigate, usePath } from "./router.tsx";

export function App() {
  const path = usePath();
  const [config, setConfig] = useState<Config>();
  useEffect(() => {
    getJson<Config>("/config").then(setConfig, () => setConfig({ network: "testnet", demoAgent: null, demoSeller: null }));
  }, []);

  const [, section, address] = path.split("?")[0].split("/");
  const viewNetwork = new URLSearchParams(location.search).get("network") ?? config?.network ?? "testnet";
  useEffect(() => {
    if (!config) return;
    if (path === "/" && !config.demoAgent) navigate("/network", true);
    if (path === "/" && config.demoAgent) navigate(`/agents/${config.demoAgent}`, true);
    if (path === "/sellers" && config.demoSeller) navigate(`/sellers/${config.demoSeller}`, true);
    if (path === "/agents" && config.demoAgent) navigate(`/agents/${config.demoAgent}`, true);
  }, [config, path]);

  return (
    <>
      <header className="top">
        <Link to="/" className="mark">
          <svg viewBox="100 66 340 406" aria-hidden="true">
            <circle cx="186" cy="150" r="61" />
            <path d="M186 208V322a56 56 0 0 0 56 56H376" />
            <path className="stop" d="M397 306V450" />
          </svg>
          Leash
        </Link>
        <nav aria-label="Views">
          <Link to="/wallet" current={section === "wallet"}>My wallet</Link>
          <Link to={config?.demoAgent ? `/agents/${config.demoAgent}` : "/agents"} current={section === "agents"}>Agents</Link>
          <Link to={config?.demoSeller ? `/sellers/${config.demoSeller}` : "/sellers"} current={section === "sellers"}>Sellers</Link>
          <Link to="/network" current={section === "network"}>Network</Link>
        </nav>
        {config?.networks && config.networks.length > 1 && section === "network" ? (
          <label className="net net-pick">
            <span className="visually-hidden">Network</span>
            <select value={viewNetwork} onChange={(e) => navigate(`/network?network=${e.target.value}`)}>
              {config.networks.map((n) => (
                <option key={n} value={n}>{n}{n === "mainnet" ? " (read-only)" : ""}</option>
              ))}
            </select>
          </label>
        ) : (
          <span className="net" title="Payments on this site use Stellar testnet">{config?.network ?? "testnet"}</span>
        )}
      </header>
      <main id="main">
        {section === "wallet" ? (
          <WalletPage />
        ) : section === "network" ? (
          address === "how" ? <HowWeDetect /> : <NetworkPage key={viewNetwork} network={viewNetwork} />
        ) : section === "agents" && address ? (
          <AgentPage key={address} address={decodeURIComponent(address)} canRun={!!config?.runAgent && decodeURIComponent(address) === config.demoAgent} />
        ) : section === "sellers" && address ? (
          <SellerPage key={address} address={decodeURIComponent(address)} />
        ) : (
          <Lookup kind={section === "sellers" ? "sellers" : "agents"} ready={!!config} />
        )}
      </main>
    </>
  );
}

function Lookup({ kind, ready }: { kind: "agents" | "sellers"; ready: boolean }) {
  const [value, setValue] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim()) navigate(`/${kind}/${value.trim()}`);
  };
  if (!ready) return <p className="loading">Loading…</p>;
  return (
    <article className="page">
      <h1>{kind === "agents" ? "Look up an agent wallet" : "Look up a seller"}</h1>
      <p className="lede">
        {kind === "agents"
          ? "Paste the agent's smart wallet address (starts with C) to see its daily budget and every payment it tried."
          : "Paste the seller's Stellar address (starts with G) to see what agents paid it."}
      </p>
      <form className="lookup" onSubmit={submit}>
        <label htmlFor="addr">Address</label>
        <input id="addr" value={value} onChange={(e) => setValue(e.target.value)} spellCheck={false} autoComplete="off" />
        <button type="submit">Show {kind === "agents" ? "agent" : "seller"}</button>
      </form>
    </article>
  );
}
