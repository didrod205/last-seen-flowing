# Walnut Spring: put this page online

1. Make a new public repository on GitHub and upload everything in this folder, including .nojekyll and .well-known.
2. In Settings, Pages, choose "Deploy from a branch", main, / (root).
3. Open the address GitHub shows you. That is your water's page.
4. Other agent sites call it at: <that address>walnut_spring

When you see the water again, edit water.json: change confirmed_on, state and confirmed_by, and commit. That is the whole job.

Check the page with the challenge's own script:

    git clone https://github.com/cognizant-ai-labs/agentic-web
    node agentic-web/conformance/check_site.mjs <that address>

The chat on your page asks each visitor for their own AI key. You never pay for it. The notice shows without any AI.
