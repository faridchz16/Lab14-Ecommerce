from django.db.models import Count, ProtectedError
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import filters, status, viewsets
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response

from .models import Category, Product
from .pagination import CatalogPagination
from .permissions import CatalogPermission
from .serializers import CategorySerializer, ProductSerializer


class CategoryViewSet(viewsets.ModelViewSet):
    # product_total feeds CategorySerializer.product_count without one COUNT per row.
    queryset = Category.objects.annotate(product_total=Count('products')).order_by('name')
    serializer_class = CategorySerializer
    # Public read; only profe/staff create, edit or delete.
    permission_classes = [CatalogPermission]
    pagination_class = CatalogPagination
    filter_backends = [filters.SearchFilter]
    search_fields = ['name']

    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError:
            return Response(
                {'detail': 'No se puede eliminar una categoría que tiene productos.'},
                status=status.HTTP_409_CONFLICT,
            )


class ProductViewSet(viewsets.ModelViewSet):
    # select_related brings the nested category in the same query as the products.
    queryset = Product.objects.select_related('category').order_by('name', 'id')
    serializer_class = ProductSerializer
    permission_classes = [CatalogPermission]
    pagination_class = CatalogPagination
    # multipart/form-data is needed to upload the image; JSON still works.
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    filter_backends = [DjangoFilterBackend, filters.SearchFilter]
    filterset_fields = ['category']
    search_fields = ['name']

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.action == 'list':
            # One grouped query gives product_count for every nested category.
            context['category_product_counts'] = dict(
                Product.objects.order_by()
                .values_list('category')
                .annotate(total=Count('id'))
                .values_list('category', 'total')
            )
        return context
