package github_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/alrayyes/forge-dashboard/internal/github"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// openPullRequestNode is one open pull request for the paging fixtures (#5425).
func openPullRequestNode(number int, title string) map[string]any {
	return map[string]any{
		"number": number, "title": title, "url": "https://github.com/alrayyes/a/pull/1",
		"isDraft": false, "author": map[string]any{"login": "someone"},
		"mergeStateStatus": "CLEAN",
		"labels":           map[string]any{"nodes": []map[string]any{}},
		"createdAt":        "2026-01-01T00:00:00Z", "updatedAt": "2026-01-01T00:00:00Z",
		"commits":          map[string]any{"nodes": []map[string]any{}},
	}
}

// pullRequestsPage is one page of a repository's pullRequests connection, with
// the cursor GitHub hands back when more follow (#5425).
func pullRequestsPage(next string, prs ...map[string]any) map[string]any {
	pageInfo := map[string]any{"hasNextPage": next != "", "endCursor": next}

	return map[string]any{"nodes": prs, "pageInfo": pageInfo}
}

// repoNodeWithPullRequests carries open pull requests plus the repo's own
// open-PR count, for the poll that falls back when the page is short (#5425).
func repoNodeWithPullRequests(name string, totalCount int, prs []map[string]any) map[string]any {
	return map[string]any{
		"name": name, "isArchived": false, "isFork": false, "viewerPermission": "WRITE",
		"owner":             map[string]any{"login": "alrayyes"},
		"pullRequestsTotal": map[string]any{"totalCount": totalCount},
		"pullRequests":      map[string]any{"nodes": prs},
		"issuesTotal":       map[string]any{"totalCount": 0},
		"issues":            map[string]any{"nodes": []map[string]any{}},
	}
}

// TestFetchRepo_PagesThroughEveryOpenPullRequest is #5425: a repository with
// more open pull requests than one page holds lost the older ones.
func TestFetchRepo_PagesThroughEveryOpenPullRequest(t *testing.T) {
	t.Parallel()

	var cursors []any
	mux := http.NewServeMux()
	mux.HandleFunc("/graphql", func(w http.ResponseWriter, r *http.Request) {
		body := readGraphQLRequest(t, r)
		if !strings.Contains(body.Query, "pullRequests(states: OPEN") {
			writeJSON(t, w, map[string]any{"data": map[string]any{}})

			return
		}
		after := body.Variables["after"]
		cursors = append(cursors, after)
		prs := pullRequestsPage("c1", openPullRequestNode(3, "newest"), openPullRequestNode(2, "middle"))
		if after == "c1" {
			prs = pullRequestsPage("", openPullRequestNode(1, "oldest"))
		}
		writeJSON(t, w, map[string]any{"data": map[string]any{"repository": map[string]any{
			"pullRequests": prs,
			"issues":       map[string]any{"nodes": []map[string]any{}},
		}}})
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	client := github.NewClient("test-token", "", srv.URL)
	prs, _, err := client.FetchRepo(t.Context(), "alrayyes", "a", "alrayyes/a")

	require.NoError(t, err)
	require.Len(t, prs, 3)
	assert.Equal(t, 1, prs[2].Number)
	assert.Equal(t, []any{nil, "c1"}, cursors)
}

// TestFetchRepo_PullRequestPageFailure_ReturnsError is #5425: a page that
// fails part way must surface as a failed read, not a short list.
func TestFetchRepo_PullRequestPageFailure_ReturnsError(t *testing.T) {
	t.Parallel()

	mux := http.NewServeMux()
	mux.HandleFunc("/graphql", func(w http.ResponseWriter, r *http.Request) {
		body := readGraphQLRequest(t, r)
		if body.Variables["after"] == "c1" {
			writeJSON(t, w, map[string]any{
				"errors": []map[string]any{{"message": "Something went wrong"}},
			})

			return
		}
		writeJSON(t, w, map[string]any{"data": map[string]any{"repository": map[string]any{
			"pullRequests": pullRequestsPage("c1", openPullRequestNode(2, "newest")),
			"issues":       map[string]any{"nodes": []map[string]any{}},
		}}})
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	client := github.NewClient("test-token", "", srv.URL)
	prs, _, err := client.FetchRepo(t.Context(), "alrayyes", "a", "alrayyes/a")

	require.Error(t, err)
	assert.Nil(t, prs)
}

// TestFetch_FirstPoll_MoreOpenPullRequestsThanOnePage_ReadsTheRest is #5425's
// other half: the batched poll holds one page per repository, so a repository
// whose own count is higher is read in full on its own.
func TestFetch_FirstPoll_MoreOpenPullRequestsThanOnePage_ReadsTheRest(t *testing.T) {
	t.Parallel()

	mux := http.NewServeMux()
	mux.HandleFunc("/graphql", func(w http.ResponseWriter, r *http.Request) {
		body := readGraphQLRequest(t, r)
		if _, isRepoFetch := body.Variables["owner"]; isRepoFetch {
			writeJSON(t, w, map[string]any{"data": map[string]any{"repository": map[string]any{
				"pullRequests": pullRequestsPage("", openPullRequestNode(2, "newest"), openPullRequestNode(1, "oldest")),
				"issues":       map[string]any{"nodes": []map[string]any{}},
			}}})

			return
		}
		writeJSON(t, w, reposPage(repoNodeWithPullRequests("a", 2, []map[string]any{openPullRequestNode(2, "newest")})))
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()

	client := github.NewClient("test-token", "", srv.URL)
	result := client.Fetch(t.Context())

	require.True(t, result.Health.Reachable)
	require.Len(t, result.PullRequests, 2, "the older pull request the batched page left out")
}
