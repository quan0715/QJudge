# Database migration baseline

New installations use the four consolidated exam, question bank and submission
migrations directly. Existing installations must have completed the migrations
in `0a93f3630` before upgrading. Keep the original `django_migrations` rows.

The PostgreSQL upgrade checks compare the schema with a fresh installation
and verify that the upgrade preserves migration records, submitted attempts and
unpublished results. The database default for `submission_results.is_hidden`
remains `TRUE`.
