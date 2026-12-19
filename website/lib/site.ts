export const REPO = "https://github.com/aminammar1/royale-gambit-ultimate";
export const API = "https://api.github.com/repos/aminammar1/royale-gambit-ultimate";
/** Always the newest release's file, with no API call. */
export const download = (file: string) => `${REPO}/releases/latest/download/${file}`;
export const INSTALL = `curl -fsSL ${download("install.sh")} | sh`;

export type Repo = { stars: number | null; tag: string | null; date: string | null };

/** Read once at build time; the page still builds when GitHub does not answer. */
export async function repoAtBuild(): Promise<Repo> {
  const get = async (url: string) => {
    try {
      const res = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  };
  const [repo, release] = await Promise.all([get(API), get(`${API}/releases/latest`)]);
  return {
    stars: typeof repo?.stargazers_count === "number" ? repo.stargazers_count : null,
    tag: typeof release?.tag_name === "string" ? release.tag_name : null,
    date: typeof release?.published_at === "string" ? release.published_at : null,
  };
}
