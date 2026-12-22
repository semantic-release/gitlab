import pathlib from "path";
import fs from "fs-extra";
import { globby } from "globby";
import { parseAllDocuments } from "yaml";

// Mirrors `glab repo publish catalog`: https://docs.gitlab.com/ci/components/#directory-structure
export default async (cwd) => {
  const paths = await globby(["templates/*.yml", "templates/*/template.yml"], { cwd });

  const components = await Promise.all(
    paths.map(async (path) => {
      const name =
        pathlib.basename(path) === "template.yml"
          ? pathlib.basename(pathlib.dirname(path))
          : pathlib.basename(path, ".yml");
      const [header] = parseAllDocuments(await fs.readFile(pathlib.resolve(cwd, path), "utf8"));
      return { name, spec: header?.toJS()?.spec ?? null, component_type: "template" };
    })
  );

  return components.sort((a, b) => a.name.localeCompare(b.name));
};
