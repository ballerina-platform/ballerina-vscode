# Run starts the integration from its own root (product-integrator#2491)

Open the workspace `run_from_integration_root_workspace`, which holds two
integrations. `users_service` serves `GET /users` on port 9097 by reading
`resources/data/users.json`, a path relative to the integration's root. Open
`users_service`'s overview, click Run Integration, and pick `users_service` if
asked. `GET http://localhost:9097/users` must return 200 with the file's
content. If the run starts from the workspace root, the file is not found and
the request returns 500.

Steps 02 to 04 stop the run and start `users_service` again in other ways:
from the workspace overview (Run asks which integration to start), with Debug
Integration, and with Run Without Debugging while `service.bal` is open. Each
must also return 200. The spec covers the first two.
