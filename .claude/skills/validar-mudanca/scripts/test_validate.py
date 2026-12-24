import unittest

from validate import SHARDS, areas, phases, plan, shard_filters


class ValidateTest(unittest.TestCase):
    def test_paths_select_only_their_area(self):
        self.assertEqual(areas(["src/frontend/src/App.tsx"]), {"frontend"})
        self.assertEqual(areas(["src/backend/a.cs", "infrastructure/ci/x.py"]),
                         {"backend", "ci"})
        self.assertEqual(areas(["docs/README.md", ""]), set())

    def test_last_shard_is_the_complement_of_the_named_shards(self):
        filters = shard_filters()
        for terms in SHARDS.values():
            for term in terms:
                self.assertIn(f"FullyQualifiedName!~{term}", filters["other"])
        self.assertNotIn("|", filters["other"])

    def test_coverage_gate_follows_the_frontend_tests(self):
        _, tasks = plan({"frontend"})
        commands = [command for _, command in tasks["frontend tests"]]
        self.assertIn("test:coverage", commands[0])
        self.assertTrue(commands[1][1].endswith("assert_frontend_critical_coverage.py"))

    def test_backend_builds_before_parallel_tests(self):
        setup, tasks = plan({"backend"})
        self.assertEqual(list(setup), ["backend build"])
        self.assertEqual(sum("integration" in name for name in tasks), len(SHARDS) + 1)

    def test_frontend_and_backend_never_compete_for_the_processor(self):
        _, tasks = plan({"frontend", "backend"})
        first, second = phases(tasks)
        self.assertTrue(all(name.startswith("frontend") for name in first))
        self.assertTrue(all(name.startswith("backend") for name in second))
        self.assertEqual(len(first) + len(second), len(tasks))


if __name__ == "__main__":
    unittest.main()
