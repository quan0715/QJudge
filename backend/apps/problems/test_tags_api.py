"""
Tests for Tag API endpoints.
"""
from django.test import TestCase
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from rest_framework import status

from .models import Tag

User = get_user_model()


class TagAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.admin = User.objects.create_user(
            username="admin_tag", email="admin_tag@test.com",
            password="pass", role="admin", is_staff=True,
        )
        self.teacher = User.objects.create_user(
            username="teacher_tag", email="teacher_tag@test.com",
            password="pass", role="teacher",
        )
        self.student = User.objects.create_user(
            username="student_tag", email="student_tag@test.com",
            password="pass", role="student",
        )
        self.tag1 = Tag.objects.create(name="DP", slug="dp", color="#0f62fe")

    # ── Admin CRUD ──────────────────────────────────────────────

    def test_admin_can_create_tag(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(
            "/api/v1/management/problems/tags/",
            {"name": "Graph", "color": "#198038"},
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["name"], "Graph")

    def test_admin_can_update_tag(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.patch(
            f"/api/v1/management/problems/tags/{self.tag1.slug}/",
            {"name": "Dynamic Programming"},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Dynamic Programming")

    def test_admin_can_delete_tag(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.delete(f"/api/v1/management/problems/tags/{self.tag1.slug}/")
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Tag.objects.filter(slug=self.tag1.slug).exists())

    # ── Teacher CRUD ────────────────────────────────────────────

    def test_teacher_can_create_tag(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            "/api/v1/management/problems/tags/",
            {"name": "Sorting"},
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_teacher_can_update_tag(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.patch(
            f"/api/v1/management/problems/tags/{self.tag1.slug}/",
            {"color": "#da1e28"},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_teacher_cannot_delete_tag(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.delete(f"/api/v1/management/problems/tags/{self.tag1.slug}/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Tag.objects.filter(slug=self.tag1.slug).exists())

    # ── Student (read-only) ─────────────────────────────────────

    def test_student_can_list_tags(self):
        self.client.force_authenticate(user=self.student)
        response = self.client.get("/api/v1/management/problems/tags/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_student_cannot_create_tag(self):
        self.client.force_authenticate(user=self.student)
        response = self.client.post(
            "/api/v1/management/problems/tags/",
            {"name": "BFS"},
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    # ── Slug auto-generation ────────────────────────────────────

    def test_slug_auto_generated(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(
            "/api/v1/management/problems/tags/",
            {"name": "Binary Search"},
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["slug"])
        self.assertIn("binary-search", response.data["slug"])

    def test_duplicate_tag_name_rejected(self):
        Tag.objects.create(name="Greedy Algo", slug="greedy-algo")
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(
            "/api/v1/management/problems/tags/",
            {"name": "Greedy Algo"},
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Tag.objects.filter(name="Greedy Algo").count(), 1)

    def test_slug_conflict_with_different_name(self):
        """Two tags whose names slugify identically get distinct slugs."""
        self.client.force_authenticate(user=self.admin)
        # Create first
        resp1 = self.client.post(
            "/api/v1/management/problems/tags/",
            {"name": "Two Pointers"},
        )
        self.assertEqual(resp1.status_code, status.HTTP_201_CREATED)
        slug1 = resp1.data["slug"]

        # Create second with different name but same slug base
        Tag.objects.filter(slug=slug1).update(name="two-pointers-original")
        resp2 = self.client.post(
            "/api/v1/management/problems/tags/",
            {"name": "Two  Pointers"},  # extra space, same slug
        )
        self.assertEqual(resp2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(resp2.data["slug"], f"{slug1}-1")
