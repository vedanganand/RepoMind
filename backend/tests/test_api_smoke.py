from backend.app.main import app


def test_health_route_is_registered():
    paths = {route.path for route in app.routes}
    assert "/api/health" in paths
    assert "/api/repositories/upload" in paths
    assert "/api/repositories/{repo_id}/reindex" in paths
    assert "/api/repositories/{repo_id}" in paths
