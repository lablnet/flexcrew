export const monitorHeader = `
<header>
  <div>
    <strong>
      DataHub · Browser monitor
    </strong>
    <br>
    <small id="hint">
      Watch runs and inspect results.
    </small>
  </div>
  <div id="summary">
    <div id="status" role="status">
      Monitor ready
    </div>
    <div id="detail">
    </div>
  </div>
  <div id="actions">
    <button data-action="run" class="primary">
      Run now
    </button>
    <button data-action="resume" hidden>
      Continue after sign-in
    </button>
    <button data-action="cancel-run" hidden>
      Cancel run
    </button>
    <button data-action="results" class="primary" hidden>
      View results
    </button>
    <button data-action="retry" hidden>
      Retry
    </button>
    <button data-action="page" hidden>
      Back to page
    </button>
    <button data-action="close">
      Close
    </button>
  </div>
</header>
`;
