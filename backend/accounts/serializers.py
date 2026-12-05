from django.contrib.auth import get_user_model
from rest_framework import serializers

User = get_user_model()

PROFE_GROUP = 'profe'


class UserSerializer(serializers.ModelSerializer):
    is_profe = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'email', 'is_staff', 'is_profe']
        read_only_fields = fields

    def get_is_profe(self, user) -> bool:
        return user.groups.filter(name=PROFE_GROUP).exists()


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    # trim_whitespace=False: spaces are valid characters in a password.
    password = serializers.CharField(trim_whitespace=False, style={'input_type': 'password'})
