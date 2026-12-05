import secrets

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import TestCase
from rest_framework.authtoken.models import Token
from rest_framework.test import APIRequestFactory, force_authenticate

from accounts.serializers import LoginSerializer, UserSerializer
from accounts.views import INVALID_CREDENTIALS, LoginView, LogoutView, MeView

User = get_user_model()

# Random password generated on every run: it is never written anywhere and
# the users below only exist inside the test database.
TEST_PASSWORD = secrets.token_urlsafe(16)


class AccountsTestCase(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.buyer = User.objects.create_user(
            username='comprador_prueba',
            password=TEST_PASSWORD,
            first_name='Ana',
            last_name='Prueba',
            email='comprador@example.com',
        )

    def login(self, data):
        request = self.factory.post('/api/auth/login/', data, format='json')
        return LoginView.as_view()(request)


class UserSerializerTests(AccountsTestCase):
    def test_fields(self):
        data = UserSerializer(self.buyer).data
        self.assertEqual(
            set(data),
            {'id', 'username', 'first_name', 'last_name', 'email', 'is_staff', 'is_profe'},
        )
        self.assertNotIn('password', data)
        self.assertFalse(data['is_staff'])
        self.assertFalse(data['is_profe'])

    def test_is_profe_true_for_profe_group(self):
        group, _ = Group.objects.get_or_create(name='profe')
        self.buyer.groups.add(group)
        self.assertTrue(UserSerializer(self.buyer).data['is_profe'])


class LoginSerializerTests(TestCase):
    def test_both_fields_required(self):
        serializer = LoginSerializer(data={})
        self.assertFalse(serializer.is_valid())
        self.assertEqual(set(serializer.errors), {'username', 'password'})

    def test_blank_fields_rejected(self):
        serializer = LoginSerializer(data={'username': '', 'password': ''})
        self.assertFalse(serializer.is_valid())
        self.assertEqual(set(serializer.errors), {'username', 'password'})


class LoginViewTests(AccountsTestCase):
    def test_success_returns_token_and_user(self):
        response = self.login({'username': 'comprador_prueba', 'password': TEST_PASSWORD})
        self.assertEqual(response.status_code, 200)
        token = Token.objects.get(user=self.buyer)
        self.assertEqual(response.data['token'], token.key)
        self.assertEqual(response.data['user']['username'], 'comprador_prueba')
        self.assertEqual(response.data['user']['email'], 'comprador@example.com')
        self.assertFalse(response.data['user']['is_profe'])

    def test_second_login_reuses_token(self):
        first = self.login({'username': 'comprador_prueba', 'password': TEST_PASSWORD})
        second = self.login({'username': 'comprador_prueba', 'password': TEST_PASSWORD})
        self.assertEqual(first.data['token'], second.data['token'])
        self.assertEqual(Token.objects.filter(user=self.buyer).count(), 1)

    def test_wrong_password_returns_401(self):
        response = self.login({'username': 'comprador_prueba', 'password': TEST_PASSWORD + 'x'})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.data['detail'], INVALID_CREDENTIALS)
        self.assertFalse(Token.objects.exists())

    def test_unknown_user_returns_401(self):
        response = self.login({'username': 'no_existe', 'password': TEST_PASSWORD})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.data['detail'], INVALID_CREDENTIALS)

    def test_inactive_user_returns_401(self):
        self.buyer.is_active = False
        self.buyer.save()
        response = self.login({'username': 'comprador_prueba', 'password': TEST_PASSWORD})
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.data['detail'], INVALID_CREDENTIALS)
        self.assertFalse(Token.objects.exists())

    def test_missing_fields_return_400(self):
        response = self.login({})
        self.assertEqual(response.status_code, 400)
        self.assertIn('username', response.data)
        self.assertIn('password', response.data)

    def test_empty_fields_return_400(self):
        response = self.login({'username': '', 'password': ''})
        self.assertEqual(response.status_code, 400)
        self.assertIn('username', response.data)
        self.assertIn('password', response.data)

    def test_stale_token_header_does_not_block_login(self):
        request = self.factory.post(
            '/api/auth/login/',
            {'username': 'comprador_prueba', 'password': TEST_PASSWORD},
            format='json',
            HTTP_AUTHORIZATION='Token token-que-ya-no-existe',
        )
        self.assertEqual(LoginView.as_view()(request).status_code, 200)


class MeViewTests(AccountsTestCase):
    def test_returns_current_user(self):
        request = self.factory.get('/api/auth/me/')
        force_authenticate(request, user=self.buyer)
        response = MeView.as_view()(request)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['id'], self.buyer.id)
        self.assertEqual(response.data['first_name'], 'Ana')

    def test_anonymous_gets_401(self):
        response = MeView.as_view()(self.factory.get('/api/auth/me/'))
        self.assertEqual(response.status_code, 401)


class LogoutViewTests(AccountsTestCase):
    def test_deletes_token_and_returns_204(self):
        token = Token.objects.create(user=self.buyer)
        request = self.factory.post('/api/auth/logout/')
        force_authenticate(request, user=self.buyer, token=token)
        response = LogoutView.as_view()(request)
        self.assertEqual(response.status_code, 204)
        self.assertFalse(Token.objects.filter(user=self.buyer).exists())

    def test_anonymous_gets_401(self):
        response = LogoutView.as_view()(self.factory.post('/api/auth/logout/'))
        self.assertEqual(response.status_code, 401)


class AuthRoutesTests(AccountsTestCase):
    """End-to-end through the published URLs /api/auth/..."""

    def test_login_me_logout_flow(self):
        response = self.client.post(
            '/api/auth/login/',
            {'username': 'comprador_prueba', 'password': TEST_PASSWORD},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 200)
        auth = {'HTTP_AUTHORIZATION': f'Token {response.json()["token"]}'}

        me = self.client.get('/api/auth/me/', **auth)
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()['username'], 'comprador_prueba')

        self.assertEqual(self.client.post('/api/auth/logout/', **auth).status_code, 204)
        # The deleted token no longer works.
        self.assertEqual(self.client.get('/api/auth/me/', **auth).status_code, 401)

    def test_login_wrong_password_route_returns_401(self):
        response = self.client.post(
            '/api/auth/login/',
            {'username': 'comprador_prueba', 'password': 'incorrecta'},
            content_type='application/json',
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()['detail'], INVALID_CREDENTIALS)

    def test_me_is_get_only(self):
        self.client.force_login(self.buyer)
        self.assertEqual(self.client.post('/api/auth/me/').status_code, 405)

    def test_existing_routes_still_work(self):
        for url in ('/api/', '/api/exams/', '/api/products/', '/api/categories/', '/api/schema/'):
            self.assertEqual(self.client.get(url).status_code, 200, url)
