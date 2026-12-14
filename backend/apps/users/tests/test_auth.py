from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from django.contrib.auth import get_user_model

from apps.users.models import UserProfile

User = get_user_model()

class AuthTests(APITestCase):
    def setUp(self):
        self.register_url = reverse('auth:password-register')
        self.login_url = reverse('auth:provider-login', kwargs={'provider': 'password'})
        
        self.user_data = {
            'username': 'testuser',
            'email': 'test@example.com',
            'password': 'StrongPassword123!',
            'password_confirm': 'StrongPassword123!'
        }

    def test_register_success(self):
        """Test successful user registration"""
        response = self.client.post(self.register_url, self.user_data)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(User.objects.filter(email='test@example.com').exists())
        self.assertIn('access_token', response.json()['data'])

    def test_email_only_registration_generates_independent_usernames(self):
        for domain in ('example.com', 'example.org'):
            email = f'alice@{domain}'
            response = self.client.post(self.register_url, {
                'email': email, 'password': self.user_data['password'],
            })
            self.assertEqual(response.status_code, status.HTTP_201_CREATED)
            user = User.objects.get(email=email)
            self.assertTrue(user.username)
            self.assertNotIn('alice', user.username)
            self.assertEqual(user.role, 'student')
            self.assertTrue(user.check_password(self.user_data['password']))

    def test_legacy_username_login(self):
        self.client.post(self.register_url, self.user_data)
        response = self.client.post(self.login_url, {
            'identifier': self.user_data['username'], 'password': self.user_data['password'],
        })
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_optional_confirmation_still_checked(self):
        response = self.client.post(self.register_url, {**self.user_data, 'password_confirm': 'different'})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(User.objects.filter(email=self.user_data['email']).exists())

    def test_register_duplicate_email(self):
        """Test registration with existing email"""
        self.client.post(self.register_url, self.user_data)
        response = self.client.post(self.register_url, self.user_data)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_login_success(self):
        """Test successful login"""
        # Register first
        self.client.post(self.register_url, self.user_data)
        
        login_data = {
            'identifier': 'test@example.com',
            'password': 'StrongPassword123!'
        }
        response = self.client.post(self.login_url, login_data)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('access_token', response.json()['data'])

    def test_login_user_uses_role_without_subscription(self):
        """Account authorization is represented by role, not a billing tier."""
        User.objects.create_user(
            username="teacher",
            email="teacher@example.com",
            password="StrongPassword123!",
            auth_provider="email",
            role="teacher",
        )

        response = self.client.post(
            self.login_url,
            {"identifier": "teacher@example.com", "password": "StrongPassword123!"},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        user = response.json()["data"]["user"]
        self.assertEqual(user["role"], "teacher")
        self.assertNotIn("subscription", user)

    def test_billing_routes_are_not_registered(self):
        response = self.client.get("/api/v1/subscriptions/me/")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_login_response_includes_onboarding_profile_state(self):
        """Completed onboarding should survive a fresh login response."""
        user = User.objects.create_user(
            username='onboarded_user',
            email='onboarded@example.com',
            password='StrongPassword123!',
            auth_provider='email',
            role='student',
        )
        profile, _ = UserProfile.objects.get_or_create(user=user)
        profile.display_name = "Onboarded User"
        profile.onboarding_completed_at = timezone.now()
        profile.save(update_fields=['display_name', 'onboarding_completed_at', 'updated_at'])

        response = self.client.post(
            self.login_url,
            {
                'identifier': 'onboarded@example.com',
                'password': 'StrongPassword123!',
            },
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.json()['data']['user']['profile']['display_name'],
            'Onboarded User',
        )
        self.assertIsNotNone(
            response.json()['data']['user']["onboarding_completed_at"]
        )

    def test_login_invalid_credentials(self):
        """Test login with wrong password"""
        User.objects.create_user(
            username='testuser',
            email='test@example.com',
            password='password123'
        )
        
        login_data = {
            'identifier': 'test@example.com',
            'password': 'wrongpassword'
        }
        response = self.client.post(self.login_url, login_data)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    # ── Incident 2026-04-07 regression: response shape & defaults ─────

    def test_login_response_contains_profile_with_all_fields(self):
        """Login response user.profile must include all preference fields."""
        self.client.post(self.register_url, self.user_data)
        response = self.client.post(
            self.login_url,
            {"identifier": "test@example.com", "password": "StrongPassword123!"},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        profile = response.json()["data"]["user"]["profile"]
        required_keys = {"display_name", "avatar_url"}
        self.assertTrue(
            required_keys.issubset(set(profile.keys())),
            f"Missing keys: {required_keys - set(profile.keys())}",
        )

    def test_new_user_default_preferred_language_is_zh_tw(self):
        """New user profile must default to zh-TW, never zh-hant."""
        self.client.post(self.register_url, self.user_data)
        response = self.client.post(
            self.login_url,
            {"identifier": "test@example.com", "password": "StrongPassword123!"},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        lang = UserProfile.objects.get(user_id=response.json()["data"]["user"]["id"]).preferred_language
        self.assertEqual(lang, "zh-TW")
        self.assertNotEqual(lang, "zh-hant")

    def test_register_response_shape(self):
        """Register response must contain success, data.access_token, data.user."""
        response = self.client.post(self.register_url, self.user_data)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(set(response.json()), {"data", "meta"})
        self.assertIn("access_token", response.json()["data"])
        self.assertIn("user", response.json()["data"])
        self.assertIn("profile", response.json()["data"]["user"])
