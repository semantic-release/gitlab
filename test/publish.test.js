import test from "ava";
import nock from "nock";
import tempy from "tempy";
import { stub } from "sinon";
import publish from "../lib/publish.js";
import authenticate from "./helpers/mock-gitlab.js";

/* eslint camelcase: ["error", {properties: "never"}] */

test.beforeEach((t) => {
  // Mock logger
  t.context.log = stub();
  t.context.error = stub();
  t.context.logger = { log: t.context.log, error: t.context.error };
});

test.afterEach.always(() => {
  // Clear nock
  nock.cleanAll();
});

test.serial("Publish a release", async (t) => {
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const pluginConfig = {};
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [],
      },
    })
    .reply(200);

  const result = await publish(pluginConfig, {
    env,
    cwd: "test/fixtures/files",
    options,
    nextRelease,
    logger: t.context.logger,
  });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlab.isDone());
});

test.serial("Publish a release with templated path", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token", FIXTURE: "upload" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const generic = { path: "${env.FIXTURE}.txt", filepath: "/upload.txt" };
  const assets = [generic];
  const uploaded = {
    url: "/uploads/upload.txt",
    alt: "upload.txt",
    full_path: "/-/project/4/66dbcd21ec5d24ed6ea225176098d52b/upload.txt",
  };
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "upload.txt",
            url: `https://gitlab.com${uploaded.full_path}`,
            filepath: "/upload.txt",
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .post(`/projects/${encodedProjectPath}/uploads`, /Content-Disposition/g)
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s", `https://gitlab.com${uploaded.full_path}`]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlab.isDone());
});

test.serial("Publish a release with assets", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const uploaded = {
    url: "/uploads/file.css",
    alt: "file.css",
    full_path: "/-/project/4/66dbcd21ec5d24ed6ea225176098d52b/file.css",
  };
  const assets = [["**", "!**/*.txt", "!.dotfile"]];
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: uploaded.alt,
            url: `https://gitlab.com${uploaded.full_path}`,
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .post(`/projects/${encodedProjectPath}/uploads`, /filename="file.css"/gm)
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s", `https://gitlab.com${uploaded.full_path}`]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with generics", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const encodedVersion = encodeURIComponent(nextRelease.version);
  const uploaded = { file: { url: "/uploads/file.css" } };
  const generic = { path: "file.css", label: "style-package", target: "generic_package", status: "hidden" };
  const assets = [generic];
  const encodedLabel = encodeURIComponent(generic.label);
  const expectedUrl = `https://gitlab.com/api/v4/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}`;
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "style-package",
            url: expectedUrl,
            link_type: "package",
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .put(
      `/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}?status=${generic.status}&select=package_file`,
      /\.test\s\{\}/gm
    )
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s (%s)", expectedUrl, uploaded.file.url]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with generics: with asset.packageName (fixed text)", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const encodedVersion = encodeURIComponent(nextRelease.version);
  const uploaded = { file: { url: "/uploads/file.css" } };
  const generic = {
    path: "file.css",
    label: "style-package",
    target: "generic_package",
    status: "hidden",
    packageName: "microk8s",
  };
  const assets = [generic];
  const encodedLabel = encodeURIComponent(generic.label);
  const encodedPackageName = encodeURIComponent(generic.packageName);
  const expectedUrl = `https://gitlab.com/api/v4/projects/${encodedProjectPath}/packages/generic/${encodedPackageName}/${encodedVersion}/${encodedLabel}`;
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "style-package",
            url: expectedUrl,
            link_type: "package",
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .put(
      `/projects/${encodedProjectPath}/packages/generic/${encodedPackageName}/${encodedVersion}/${encodedLabel}?status=${generic.status}&select=package_file`,
      /\.test\s\{\}/gm
    )
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s (%s)", expectedUrl, uploaded.file.url]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with generics: with asset.packageName (template)", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = {
    gitHead: "123",
    gitTag: "v1.0.0-alpha.1",
    notes: "Test release note body",
    version: "1.0.0-alpha.1",
    channel: "alpha",
  };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const encodedVersion = encodeURIComponent(nextRelease.version);
  const uploaded = { file: { url: "/uploads/file.css" } };
  const generic = {
    path: "file.css",
    label: "style-package",
    target: "generic_package",
    status: "hidden",
    packageName: "${nextRelease.channel}",
  };
  const assets = [generic];
  const encodedLabel = encodeURIComponent(generic.label);
  const expectedUrl = `https://gitlab.com/api/v4/projects/${encodedProjectPath}/packages/generic/alpha/${encodedVersion}/${encodedLabel}`;
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "style-package",
            url: expectedUrl,
            link_type: "package",
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .put(
      `/projects/${encodedProjectPath}/packages/generic/alpha/${encodedVersion}/${encodedLabel}?status=${generic.status}&select=package_file`,
      /\.test\s\{\}/gm
    )
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s (%s)", expectedUrl, uploaded.file.url]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with generics (without label - issue #823)", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const encodedVersion = encodeURIComponent(nextRelease.version);
  const uploaded = { file: { url: "/uploads/file.css" } };
  const generic = { path: "file.css", target: "generic_package", status: "hidden" };
  const assets = [generic];
  const encodedLabel = encodeURIComponent(generic.path);
  const expectedUrl = `https://gitlab.com/api/v4/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}`;
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "file.css",
            url: expectedUrl,
            link_type: "package",
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .put(
      `/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}?status=${generic.status}&select=package_file`,
      /\.test\s\{\}/gm
    )
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s (%s)", expectedUrl, uploaded.file.url]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with generics and external storage provider (http)", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const encodedVersion = encodeURIComponent(nextRelease.version);
  const uploaded = { file: { url: "http://aws.example.com/bucket/gitlab/file.css" } };
  const generic = { path: "file.css", label: "style-package", target: "generic_package", status: "hidden" };
  const assets = [generic];
  const encodedLabel = encodeURIComponent(generic.label);
  const expectedUrl = `https://gitlab.com/api/v4/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}`;
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "style-package",
            url: expectedUrl,
            link_type: "package",
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .put(
      `/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}?status=${generic.status}&select=package_file`,
      /\.test\s\{\}/gm
    )
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s (%s)", expectedUrl, uploaded.file.url]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with generics and external storage provider (https)", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const encodedVersion = encodeURIComponent(nextRelease.version);
  const uploaded = { file: { url: "https://aws.example.com/bucket/gitlab/file.css" } };
  const generic = { path: "file.css", label: "style-package", target: "generic_package", status: "hidden" };
  const assets = [generic];
  const encodedLabel = encodeURIComponent(generic.label);
  const expectedUrl = `https://gitlab.com/api/v4/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}`;
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "style-package",
            url: expectedUrl,
            link_type: "package",
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .put(
      `/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}?status=${generic.status}&select=package_file`,
      /\.test\s\{\}/gm
    )
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s (%s)", expectedUrl, uploaded.file.url]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with generics and external storage provider (ftp)", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const encodedVersion = encodeURIComponent(nextRelease.version);
  const uploaded = { file: { url: "ftp://drive.example.com/gitlab/file.css" } };
  const generic = { path: "file.css", label: "style-package", target: "generic_package", status: "hidden" };
  const assets = [generic];
  const encodedLabel = encodeURIComponent(generic.label);
  const expectedUrl = `https://gitlab.com/api/v4/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}`;
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "style-package",
            url: expectedUrl,
            link_type: "package",
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .put(
      `/projects/${encodedProjectPath}/packages/generic/release/${encodedVersion}/${encodedLabel}?status=${generic.status}&select=package_file`,
      /\.test\s\{\}/gm
    )
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s (%s)", expectedUrl, uploaded.file.url]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with asset type and permalink", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const uploaded = {
    url: "/uploads/file.css",
    alt: "file.css",
    link_type: "package",
    filepath: "/dist/file.css",
    full_path: "/-/project/4/66dbcd21ec5d24ed6ea225176098d52b/file.css",
  };
  const assets = [
    {
      path: ["**", "!**/*.txt", "!.dotfile"],
      type: "package",
      filepath: "/dist/file.css",
    },
  ];
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: uploaded.alt,
            url: `https://gitlab.com${uploaded.full_path}`,
            link_type: uploaded.link_type,
            filepath: uploaded.filepath,
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .post(`/projects/${encodedProjectPath}/uploads`, /filename="file.css"/gm)
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s", `https://gitlab.com${uploaded.full_path}`]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with an asset with a template label", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const uploaded = {
    url: "/uploads/file.css",
    alt: "file.css",
    full_path: "/-/project/4/66dbcd21ec5d24ed6ea225176098d52b/file.css",
  };
  const assets = [
    {
      label: `file-v\${nextRelease.version}.css`,
      path: "file.css",
      type: "other",
      filepath: "/dist/file.css",
    },
  ];
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "file-v1.0.0.css",
            url: `https://gitlab.com${uploaded.full_path}`,
            link_type: "other",
            filepath: "/dist/file.css",
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .post(`/projects/${encodedProjectPath}/uploads`, /filename="file.css"/gm)
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s", `https://gitlab.com${uploaded.full_path}`]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release (with an link) with variables", async (t) => {
  process.env.TYPE = "other";
  process.env.FILEPATH = "/dist/file.css";
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const uploaded = {
    url: "/uploads/file.css",
    alt: "file.css",
    full_path: "/-/project/4/66dbcd21ec5d24ed6ea225176098d52b/file.css",
  };
  const assets = [
    {
      label: `README-v\${nextRelease.version}.md`,
      type: `\${process.env.TYPE}`,
      url: `https://gitlab.com/gitlab-org/gitlab/-/blob/master/README-v\${nextRelease.version}.md`,
    },
    {
      label: "file.css",
      path: "file.css",
      type: "other",
      filepath: `\${process.env.FILEPATH}`,
    },
  ];
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "README-v1.0.0.md",
            url: "https://gitlab.com/gitlab-org/gitlab/-/blob/master/README-v1.0.0.md",
            link_type: "other",
          },
          {
            name: "file.css",
            url: `https://gitlab.com${uploaded.full_path}`,
            link_type: "other",
            filepath: "/dist/file.css",
          },
        ],
      },
    })
    .reply(200);

  const gitlabUpload = authenticate(env)
    .post(`/projects/${encodedProjectPath}/uploads`, /filename="file.css"/gm)
    .reply(200, uploaded);
  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s", `https://gitlab.com${uploaded.full_path}`]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());

  delete process.env.TYPE;
  delete process.env.FILEPATH;
});

test.serial("Publish a release with a milestone", async (t) => {
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const pluginConfig = { milestones: ["1.2.3"] };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [],
      },
      milestones: ["1.2.3"],
    })
    .reply(200);

  const result = await publish(pluginConfig, {
    env,
    cwd: "test/fixtures/files",
    options,
    nextRelease,
    logger: t.context.logger,
  });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlab.isDone());
});

test.serial("Publish a release with array of missing assets", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const emptyDirectory = tempy.directory();
  const assets = [emptyDirectory, { path: "missing.txt", label: "missing.txt" }];
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [],
      },
    })
    .reply(200);
  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlab.isDone());
});

test.serial("Publish a release with one asset and custom label", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const uploaded = {
    url: "/uploads/upload.txt",
    full_path: "/-/project/4/66dbcd21ec5d24ed6ea225176098d52b/upload.txt",
  };
  const assetLabel = "Custom Label";
  const assets = [{ path: "upload.txt", label: assetLabel }];
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: assetLabel,
            url: `https://gitlab.com${uploaded.full_path}`,
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .post(`/projects/${encodedProjectPath}/uploads`, /filename="upload.txt"/gm)
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s", `https://gitlab.com${uploaded.full_path}`]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlabUpload.isDone());
  t.true(gitlab.isDone());
});

test.serial("Publish a release with missing release notes", async (t) => {
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const pluginConfig = {};
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.gitTag,
      assets: {
        links: [],
      },
    })
    .reply(200);

  const result = await publish(pluginConfig, {
    env,
    cwd: "test/fixtures/files",
    options,
    nextRelease,
    logger: t.context.logger,
  });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlab.isDone());
});

test.serial("Publish a release with an asset link", async (t) => {
  const cwd = "test/fixtures/files";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const link = {
    label: "README.md",
    type: "other",
    url: "https://gitlab.com/gitlab-org/gitlab/-/blob/master/README.md",
  };
  const assets = [link];
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "README.md",
            url: `https://gitlab.com/gitlab-org/gitlab/-/blob/master/README.md`,
            link_type: "other",
          },
        ],
      },
    })
    .reply(200);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlab.isDone());
});

test.serial("Publish a release with error response", async (t) => {
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const pluginConfig = {};
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);
  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [],
      },
    })
    .reply(499, { message: "Something went wrong" });

  const error = await t.throwsAsync(
    publish(pluginConfig, { env, cwd: "test/fixtures/files", options, nextRelease, logger: t.context.logger })
  );
  t.is(error.message, `Response code 499 (Something went wrong)`);
  t.true(gitlab.isDone());
});

test.serial("Throw SemanticReleaseError for invalid generic package file names", async (t) => {
  const cwd = "test/fixtures/files";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: "https://gitlab.com/test_user/test_repo.git" };
  const assets = [
    { path: "file.css", label: "Style package", target: "generic_package" },
    { path: "upload.txt", label: "@upload", target: "generic_package" },
    { path: "upload_other.txt", label: "upload~", target: "generic_package" },
  ];

  const error = await t.throwsAsync(publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger }));

  t.is(error.name, "SemanticReleaseError");
  t.is(error.code, "EINVALIDGENERICPACKAGEFILENAME");
  for (const fileName of ["Style package", "@upload", "upload~"]) {
    t.true(error.details.includes(`'${fileName}'`));
  }
});

test.serial("Publish a release with templated wildcard path", async (t) => {
  const cwd = "test/fixtures";
  const owner = "test_user";
  const repo = "test_repo";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body", version: "1.0.0" };
  const options = { repositoryUrl: `https://gitlab.com/${owner}/${repo}.git` };
  const encodedProjectPath = encodeURIComponent(`${owner}/${repo}`);
  const encodedGitTag = encodeURIComponent(nextRelease.gitTag);

  const assets = ["versioned/upload_v${nextRelease.version}.txt"];

  const uploaded = {
    url: "/uploads/upload_v1.0.0.txt",
    alt: "upload_v1.0.0.txt",
    full_path: "/-/project/4/66dbcd21ec5d24ed6ea225176098d52b/upload_v1.0.0.txt",
  };

  const gitlab = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: {
        links: [
          {
            name: "upload_v1.0.0.txt",
            url: `https://gitlab.com${uploaded.full_path}`,
          },
        ],
      },
    })
    .reply(200);
  const gitlabUpload = authenticate(env)
    .post(`/projects/${encodedProjectPath}/uploads`, /Content-Disposition.*upload_v1\.0\.0\.txt/g)
    .reply(200, uploaded);

  const result = await publish({ assets }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(result.url, `https://gitlab.com/${owner}/${repo}/-/releases/${encodedGitTag}`);
  t.deepEqual(t.context.log.args[0], ["Uploaded file: %s", `https://gitlab.com${uploaded.full_path}`]);
  t.deepEqual(t.context.log.args[1], ["Published GitLab release: %s", nextRelease.gitTag]);
  t.true(gitlab.isDone());
  t.true(gitlabUpload.isDone());
});

const catalogComponents = [
  { name: "build", spec: {}, component_type: "template" },
  { name: "deploy", spec: { inputs: { environment: null } }, component_type: "template" },
  { name: "lint", spec: { inputs: { stage: { default: "test" } } }, component_type: "template" },
];

const mockCatalogRelease = (env, encodedProjectPath, nextRelease, isCatalogResource) => {
  const release = authenticate(env)
    .post(`/projects/${encodedProjectPath}/releases`, {
      tag_name: nextRelease.gitTag,
      description: nextRelease.notes,
      assets: { links: [] },
    })
    .reply(200);
  const graphql = authenticate(env, { gitlabApiPathPrefix: "/api" })
    .post("/graphql", (body) => body.variables.fullPath === "test_user/test_repo")
    .reply(200, { data: { project: { isCatalogResource } } });
  return [release, graphql];
};

test.serial("Publish a release to the CI/CD catalog", async (t) => {
  const cwd = "test/fixtures/catalog";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: "https://gitlab.com/test_user/test_repo.git" };
  const encodedProjectPath = encodeURIComponent("test_user/test_repo");
  const catalogUrl = "https://gitlab.com/explore/catalog/test_user/test_repo";
  const mocks = mockCatalogRelease(env, encodedProjectPath, nextRelease, true);
  const catalog = authenticate(env)
    .post(`/projects/${encodedProjectPath}/catalog/publish`, {
      version: nextRelease.gitTag,
      metadata: { components: catalogComponents },
    })
    .reply(201, { catalog_url: catalogUrl });

  await publish({}, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.deepEqual(t.context.log.args[1], [
    "Published release %s to the GitLab CI/CD catalog: %s",
    nextRelease.gitTag,
    catalogUrl,
  ]);
  t.true(mocks.every((mock) => mock.isDone()));
  t.true(catalog.isDone());
});

test.serial("Do not publish to the CI/CD catalog if the project is not a catalog project", async (t) => {
  const cwd = "test/fixtures/catalog";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: "https://gitlab.com/test_user/test_repo.git" };
  const mocks = mockCatalogRelease(env, encodeURIComponent("test_user/test_repo"), nextRelease, false);

  await publish({}, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(t.context.log.callCount, 1);
  t.true(mocks.every((mock) => mock.isDone()));
});

test.serial("Treat an already published CI/CD catalog release as success", async (t) => {
  const cwd = "test/fixtures/catalog";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: "https://gitlab.com/test_user/test_repo.git" };
  const encodedProjectPath = encodeURIComponent("test_user/test_repo");
  const mocks = mockCatalogRelease(env, encodedProjectPath, nextRelease, true);
  const catalog = authenticate(env)
    .post(`/projects/${encodedProjectPath}/catalog/publish`)
    .once()
    .reply(422, { message: "Release has already been published" });

  await publish({}, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.deepEqual(t.context.log.args[1], [
    "Release %s is already published to the GitLab CI/CD catalog",
    nextRelease.gitTag,
  ]);
  t.true(mocks.every((mock) => mock.isDone()));
  t.true(catalog.isDone());
});

test.serial("Throw if publishing to the CI/CD catalog fails", async (t) => {
  const cwd = "test/fixtures/catalog";
  const env = { GITLAB_TOKEN: "gitlab_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: "https://gitlab.com/test_user/test_repo.git" };
  const encodedProjectPath = encodeURIComponent("test_user/test_repo");
  const mocks = mockCatalogRelease(env, encodedProjectPath, nextRelease, true);
  const catalog = authenticate(env)
    .post(`/projects/${encodedProjectPath}/catalog/publish`)
    .reply(403, { message: "403 Forbidden" });

  const error = await t.throwsAsync(publish({}, { env, cwd, options, nextRelease, logger: t.context.logger }));

  t.is(error.message, "Response code 403 (403 Forbidden)");
  t.true(mocks.every((mock) => mock.isDone()));
  t.true(catalog.isDone());
});

test.serial("Publish to the CI/CD catalog without the GraphQL check when using a job token", async (t) => {
  const cwd = "test/fixtures/catalog";
  const env = { CI_JOB_TOKEN: "job_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: "https://gitlab.com/test_user/test_repo.git" };
  const encodedProjectPath = encodeURIComponent("test_user/test_repo");
  const catalogUrl = "https://gitlab.com/explore/catalog/test_user/test_repo";
  const release = authenticate(env, { useJobToken: true }).post(`/projects/${encodedProjectPath}/releases`).reply(200);
  const catalog = authenticate(env, { useJobToken: true })
    .post(`/projects/${encodedProjectPath}/catalog/publish`, {
      version: nextRelease.gitTag,
      metadata: { components: catalogComponents },
    })
    .reply(201, { catalog_url: catalogUrl });

  await publish({ useJobToken: true }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.deepEqual(t.context.log.args[1], [
    "Published release %s to the GitLab CI/CD catalog: %s",
    nextRelease.gitTag,
    catalogUrl,
  ]);
  t.true(release.isDone());
  t.true(catalog.isDone());
});

test.serial("Do not fail when using a job token and the project is not a catalog project", async (t) => {
  const cwd = "test/fixtures/catalog";
  const env = { CI_JOB_TOKEN: "job_token" };
  const nextRelease = { gitHead: "123", gitTag: "v1.0.0", notes: "Test release note body" };
  const options = { repositoryUrl: "https://gitlab.com/test_user/test_repo.git" };
  const encodedProjectPath = encodeURIComponent("test_user/test_repo");
  const release = authenticate(env, { useJobToken: true }).post(`/projects/${encodedProjectPath}/releases`).reply(200);
  const catalog = authenticate(env, { useJobToken: true })
    .post(`/projects/${encodedProjectPath}/catalog/publish`)
    .once()
    .reply(422, { message: "Project is not a catalog resource" });

  await publish({ useJobToken: true }, { env, cwd, options, nextRelease, logger: t.context.logger });

  t.is(t.context.log.callCount, 1);
  t.true(release.isDone());
  t.true(catalog.isDone());
});
