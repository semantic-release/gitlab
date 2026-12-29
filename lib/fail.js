import { template } from "lodash-es";
import urlJoin from "url-join";
import got from "got";
import _debug from "debug";
const debug = _debug("semantic-release:gitlab");
import resolveConfig from "./resolve-config.js";
import getFailComment from "./get-fail-comment.js";
import getProjectContext from "./get-project-context.js";

export default async (pluginConfig, context) => {
  const {
    options: { repositoryUrl },
    branch,
    errors,
    logger,
  } = context;
  const {
    gitlabToken,
    tokenHeader,
    gitlabUrl,
    gitlabApiUrl,
    failComment,
    failTitle,
    failCommentCondition,
    labels,
    assignee,
    proxy,
    retryLimit,
    retryStatusCodes,
    useJobToken,
  } = resolveConfig(pluginConfig, context);
  const { encodedProjectPath, projectApiUrl } = getProjectContext(context, gitlabUrl, gitlabApiUrl, repositoryUrl);

  const apiOptions = {
    headers: { [tokenHeader]: gitlabToken },
    retry: {
      limit: retryLimit,
      statusCodes: retryStatusCodes,
    },
  };

  if (failComment === false || failTitle === false) {
    logger.log("Skip issue creation.");
    logger.error(`Failure reporting should be disabled via 'failCommentCondition'.
Using 'false' for 'failComment' or 'failTitle' is deprecated and will be removed in a future major version.`);
  } else if (failCommentCondition === false) {
    logger.log(
      "Skip issue creation." + useJobToken
        ? " Setting 'failComment' or 'failTitle' has no effect when 'useJobToken' is set."
        : ""
    );
  } else {
    const encodedFailTitle = encodeURIComponent(failTitle);
    const description = failComment ? template(failComment)({ branch, errors }) : getFailComment(branch, errors);

    const issuesEndpoint = urlJoin(projectApiUrl, `issues`);
    const openFailTitleIssueEndpoint = urlJoin(issuesEndpoint, `?state=opened&search=${encodedFailTitle}`);

    const openFailTitleIssues = await got.get(openFailTitleIssueEndpoint, { ...apiOptions, ...proxy }).json();
    const existingIssue = openFailTitleIssues.find((openFailTitleIssue) => openFailTitleIssue.title === failTitle);

    const canCommentOnOrCreateIssue = failCommentCondition
      ? template(failCommentCondition)({ ...context, issue: existingIssue })
      : true;
    if (canCommentOnOrCreateIssue) {
      if (existingIssue) {
        debug("comment on issue: %O", existingIssue);

        const issueNotesEndpoint = urlJoin(
          gitlabApiUrl,
          `/projects/${existingIssue.project_id}/issues/${existingIssue.iid}/notes`
        );
        await got.post(issueNotesEndpoint, {
          ...apiOptions,
          ...proxy,
          json: { body: description },
        });

        const { id, web_url } = existingIssue;
        logger.log("Commented on issue #%d: %s.", id, web_url);
      } else {
        const newIssue = { id: encodedProjectPath, description, labels, title: failTitle, assignee_id: assignee };
        debug("create issue: %O", newIssue);

        /* eslint camelcase: off */
        const { id, web_url } = await got
          .post(issuesEndpoint, {
            ...apiOptions,
            ...proxy,
            json: newIssue,
          })
          .json();
        logger.log("Created issue #%d: %s.", id, web_url);
      }
    } else {
      logger.log("Skip commenting on or creating an issue.");
    }
  }
};
