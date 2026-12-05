from decimal import Decimal

from django.contrib.auth.models import Group, User
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from catalog.models import Category, Product
from catalog.testing import TempMediaMixin, make_png_upload

PRODUCTS_URL = '/api/products/'
CATEGORIES_URL = '/api/categories/'


def product_url(product_id):
    return f'{PRODUCTS_URL}{product_id}/'


def category_url(category_id):
    return f'{CATEGORIES_URL}{category_id}/'


class CatalogApiTestCase(TempMediaMixin, TestCase):
    @classmethod
    def setUpTestData(cls):
        profe_group, _ = Group.objects.get_or_create(name='profe')
        agente_group, _ = Group.objects.get_or_create(name='agente')

        cls.profe = User.objects.create_user(username='profe', password='x')
        cls.profe.groups.add(profe_group)
        cls.profe_token = Token.objects.create(user=cls.profe)

        cls.agente = User.objects.create_user(username='agente', password='x')
        cls.agente.groups.add(agente_group)
        cls.agente_token = Token.objects.create(user=cls.agente)

        cls.customer = User.objects.create_user(username='cliente', password='x')
        cls.customer_token = Token.objects.create(user=cls.customer)

        cls.laptops = Category.objects.create(name='Laptops', slug='laptops')
        cls.audio = Category.objects.create(name='Audio', slug='audio')
        cls.laptop = Product.objects.create(
            category=cls.laptops, name='Laptop 14', price=Decimal('3299.00'), stock=5,
        )
        cls.speaker = Product.objects.create(
            category=cls.audio, name='Parlante Portátil', price=Decimal('189.90'), stock=20,
        )
        cls.headphones = Product.objects.create(
            category=cls.audio, name='Audífonos Bluetooth', price=Decimal('399.00'), stock=12,
        )

    def setUp(self):
        self.client = APIClient()

    def use_token(self, token):
        self.client.credentials(HTTP_AUTHORIZATION=f'Token {token.key}')


class ProductListTests(CatalogApiTestCase):
    def test_list_is_public_and_nests_category(self):
        response = self.client.get(PRODUCTS_URL)

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body['count'], 3)
        speaker = next(item for item in body['results'] if item['id'] == self.speaker.id)
        self.assertEqual(
            speaker['category'],
            {'id': self.audio.id, 'name': 'Audio', 'slug': 'audio', 'description': '', 'product_count': 2},
        )

    def test_list_runs_a_fixed_number_of_queries(self):
        # count + products JOIN categories + product counts per category
        with self.assertNumQueries(3):
            self.client.get(PRODUCTS_URL)

    def test_query_count_does_not_grow_with_products(self):
        with CaptureQueriesContext(connection) as before:
            self.client.get(PRODUCTS_URL)
        for number in range(8):
            Product.objects.create(category=self.laptops, name=f'Extra {number}', price=Decimal('1'), stock=1)
        with CaptureQueriesContext(connection) as after:
            self.client.get(PRODUCTS_URL)
        self.assertEqual(len(after), len(before))

    def test_paginates_twelve_per_page(self):
        for number in range(10):
            Product.objects.create(category=self.laptops, name=f'Extra {number:02}', price=Decimal('1'), stock=1)

        first = self.client.get(PRODUCTS_URL).json()
        second = self.client.get(PRODUCTS_URL, {'page': 2}).json()

        self.assertEqual(first['count'], 13)
        self.assertEqual(len(first['results']), 12)
        self.assertIsNotNone(first['next'])
        self.assertEqual(len(second['results']), 1)
        self.assertIsNone(second['next'])

    def test_page_size_is_capped(self):
        Product.objects.bulk_create(
            Product(category=self.laptops, name=f'Extra {number:02}', price=Decimal('1'), stock=1)
            for number in range(50)
        )
        response = self.client.get(PRODUCTS_URL, {'page_size': 1000})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()['results']), 48)

    def test_filters_by_category(self):
        response = self.client.get(PRODUCTS_URL, {'category': self.audio.id})

        self.assertEqual(response.status_code, 200)
        names = {item['name'] for item in response.json()['results']}
        self.assertEqual(names, {'Parlante Portátil', 'Audífonos Bluetooth'})

    def test_filter_with_unknown_category_is_rejected(self):
        response = self.client.get(PRODUCTS_URL, {'category': 9999})
        self.assertEqual(response.status_code, 400)
        self.assertIn('category', response.json())

    def test_searches_by_name(self):
        response = self.client.get(PRODUCTS_URL, {'search': 'parlante'})
        self.assertEqual([item['id'] for item in response.json()['results']], [self.speaker.id])

    def test_retrieve_product(self):
        response = self.client.get(product_url(self.laptop.id))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['category']['id'], self.laptops.id)
        self.assertEqual(response.json()['price'], '3299.00')


class ProductWriteTests(CatalogApiTestCase):
    def setUp(self):
        super().setUp()
        self.use_token(self.profe_token)

    def test_create_with_category_id(self):
        response = self.client.post(
            PRODUCTS_URL,
            {'category_id': self.audio.id, 'name': 'Micrófono USB', 'price': '279.00', 'stock': 3},
            format='json',
        )

        self.assertEqual(response.status_code, 201, response.content)
        body = response.json()
        self.assertEqual(body['category']['id'], self.audio.id)
        self.assertEqual(body['category']['name'], 'Audio')
        self.assertTrue(Product.objects.filter(name='Micrófono USB', category=self.audio).exists())

    def test_create_with_image_as_multipart(self):
        response = self.client.post(
            PRODUCTS_URL,
            {
                'category_id': self.laptops.id,
                'name': 'Laptop Gamer',
                'price': '5499.90',
                'stock': 2,
                'image': make_png_upload('gamer.png'),
            },
            format='multipart',
        )

        self.assertEqual(response.status_code, 201, response.content)
        self.assertTrue(response.json()['image'].startswith('http://testserver/media/products/gamer'))

    def test_create_without_category_id_is_rejected(self):
        response = self.client.post(PRODUCTS_URL, {'name': 'Huérfano', 'price': '1', 'stock': 1}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['category_id'], ['La categoría es obligatoria.'])

    def test_create_with_negative_price_is_rejected(self):
        response = self.client.post(
            PRODUCTS_URL,
            {'category_id': self.audio.id, 'name': 'Error', 'price': '-5', 'stock': 1},
            format='json',
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()['price'], ['El precio no puede ser negativo.'])

    def test_full_update(self):
        response = self.client.put(
            product_url(self.laptop.id),
            {'category_id': self.audio.id, 'name': 'Laptop 14 v2', 'description': 'Nueva', 'price': '3000.00', 'stock': 1},
            format='json',
        )

        self.assertEqual(response.status_code, 200, response.content)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.name, 'Laptop 14 v2')
        self.assertEqual(self.laptop.category, self.audio)
        self.assertEqual(self.laptop.price, Decimal('3000.00'))

    def test_partial_update(self):
        response = self.client.patch(product_url(self.laptop.id), {'stock': 0}, format='json')

        self.assertEqual(response.status_code, 200)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock, 0)
        self.assertEqual(self.laptop.category, self.laptops)

    def test_delete(self):
        response = self.client.delete(product_url(self.laptop.id))
        self.assertEqual(response.status_code, 204)
        self.assertFalse(Product.objects.filter(pk=self.laptop.id).exists())


class ProductPermissionTests(CatalogApiTestCase):
    def test_anonymous_cannot_create(self):
        response = self.client.post(
            PRODUCTS_URL, {'category_id': self.audio.id, 'name': 'X', 'price': '1', 'stock': 1}, format='json',
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(Product.objects.count(), 3)

    def test_anonymous_cannot_update(self):
        response = self.client.patch(product_url(self.laptop.id), {'stock': 0}, format='json')
        self.assertEqual(response.status_code, 401)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock, 5)

    def test_anonymous_cannot_delete(self):
        response = self.client.delete(product_url(self.laptop.id))
        self.assertEqual(response.status_code, 401)
        self.assertTrue(Product.objects.filter(pk=self.laptop.id).exists())

    def test_invalid_token_is_rejected(self):
        self.client.credentials(HTTP_AUTHORIZATION='Token not-a-real-token')
        response = self.client.delete(product_url(self.laptop.id))
        self.assertEqual(response.status_code, 401)

    def test_user_outside_profe_group_cannot_write(self):
        self.use_token(self.customer_token)
        response = self.client.delete(product_url(self.laptop.id))
        self.assertEqual(response.status_code, 403)
        self.assertTrue(Product.objects.filter(pk=self.laptop.id).exists())

    def test_agent_only_reads_the_catalog(self):
        # CatalogPermission: only profe/staff manage products; the agent reads.
        self.use_token(self.agente_token)
        self.assertEqual(self.client.get(PRODUCTS_URL).status_code, 200)
        self.assertEqual(self.client.patch(product_url(self.laptop.id), {'stock': 1}, format='json').status_code, 403)
        self.assertEqual(self.client.delete(product_url(self.laptop.id)).status_code, 403)
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.stock, 5)

    def test_buyer_reads_but_cannot_create_or_update(self):
        self.use_token(self.customer_token)
        self.assertEqual(self.client.get(product_url(self.laptop.id)).status_code, 200)
        payload = {'category_id': self.audio.id, 'name': 'Micrófono', 'price': '99.00', 'stock': 3}
        self.assertEqual(self.client.post(PRODUCTS_URL, payload, format='json').status_code, 403)
        self.assertEqual(
            self.client.patch(product_url(self.laptop.id), {'price': '1.00'}, format='json').status_code,
            403,
        )
        self.assertFalse(Product.objects.filter(name='Micrófono').exists())
        self.laptop.refresh_from_db()
        self.assertEqual(self.laptop.price, Decimal('3299.00'))

    def test_staff_without_group_can_write(self):
        staff = User.objects.create_user(username='staff_prueba', is_staff=True)
        self.use_token(Token.objects.create(user=staff))
        response = self.client.patch(product_url(self.laptop.id), {'stock': 7}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.delete(product_url(self.speaker.id)).status_code, 204)


class CategoryApiTests(CatalogApiTestCase):
    def test_list_is_public_with_product_count(self):
        response = self.client.get(CATEGORIES_URL)

        self.assertEqual(response.status_code, 200)
        counts = {item['name']: item['product_count'] for item in response.json()['results']}
        self.assertEqual(counts, {'Audio': 2, 'Laptops': 1})

    def test_list_runs_a_fixed_number_of_queries(self):
        with self.assertNumQueries(2):
            self.client.get(CATEGORIES_URL)

    def test_create_requires_token(self):
        payload = {'name': 'Cámaras', 'slug': 'camaras'}
        self.assertEqual(self.client.post(CATEGORIES_URL, payload, format='json').status_code, 401)

    def test_buyer_and_agent_cannot_write_categories(self):
        payload = {'name': 'Cámaras', 'slug': 'camaras'}
        for token in (self.customer_token, self.agente_token):
            self.use_token(token)
            self.assertEqual(self.client.post(CATEGORIES_URL, payload, format='json').status_code, 403)
            self.assertEqual(
                self.client.patch(category_url(self.audio.id), {'name': 'X'}, format='json').status_code,
                403,
            )
            self.assertEqual(self.client.delete(category_url(self.laptops.id)).status_code, 403)
        self.assertFalse(Category.objects.filter(slug='camaras').exists())
        self.audio.refresh_from_db()
        self.assertEqual(self.audio.name, 'Audio')

        self.use_token(self.profe_token)
        response = self.client.post(CATEGORIES_URL, payload, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()['product_count'], 0)

    def test_delete_category_with_products_returns_conflict(self):
        self.use_token(self.profe_token)
        response = self.client.delete(category_url(self.audio.id))
        self.assertEqual(response.status_code, 409)
        self.assertTrue(Category.objects.filter(pk=self.audio.id).exists())

    def test_delete_empty_category(self):
        empty = Category.objects.create(name='Vacía', slug='vacia')
        self.use_token(self.profe_token)
        self.assertEqual(self.client.delete(category_url(empty.id)).status_code, 204)


class QuizRoutesStillWorkTests(TestCase):
    def test_quiz_endpoints_are_untouched(self):
        client = APIClient()
        self.assertEqual(client.get('/api/').status_code, 200)
        self.assertEqual(client.get('/api/exams/').status_code, 200)
        self.assertEqual(client.get('/api/questions/').status_code, 200)
