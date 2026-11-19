import re
import unittest
from pathlib import Path


class ClerkThirdPartyAuthConfigTest(unittest.TestCase):
    def test_local_supabase_trusts_only_the_plp_development_clerk_issuer(self):
        config_path = Path(__file__).resolve().parents[2] / "supabase" / "config.toml"
        config = config_path.read_text(encoding="utf-8")
        match = re.search(
            r"(?ms)^\[auth\.third_party\.clerk\]\s*(.*?)(?=^\[|\Z)", config
        )
        self.assertIsNotNone(match, "local Supabase Clerk provider must be configured")
        clerk = dict(re.findall(r'^([a-z_]+)\s*=\s*(.+?)\s*$', match.group(1), re.M))

        self.assertEqual(clerk.get("enabled"), "true")
        self.assertEqual(clerk.get("domain"), '"renewing-colt-76.clerk.accounts.dev"')
        self.assertNotEqual(clerk.get("domain"), '"clerk.pakloginpak.web.id"')


if __name__ == "__main__":
    unittest.main()
