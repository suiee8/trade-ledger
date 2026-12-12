# 15. Bind one Google subject

Accepted for implementation. A single DuckDB journal has no tenant boundary. Public mode uses Authlib with PKCE, a verified email allow-list and a persistent digest of the first accepted subject. Sessions are process-local. Deployment needs one process and supervised enrollment. See google-signin-setup.md.
