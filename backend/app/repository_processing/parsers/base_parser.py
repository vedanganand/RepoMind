
from abc import ABC, abstractmethod


class BaseParser(ABC):
    """
    Common blueprint for all programming-language parsers.
    """

    @abstractmethod
    def parse(self, source_code, file_path):
        """
        Parse source code and return structured information.

        Every language-specific parser must implement this method.
        """
        pass
